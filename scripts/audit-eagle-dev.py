"""Merge identical inputs and audit saved copper without the planner's edge graph."""
import json
import runpy
from collections import Counter
from pathlib import Path
from shapely import STRtree, union_all

bench = runpy.run_path(str(Path(__file__).with_name("bench-eagle-whole.py")))
from build_ground_plane import shape
from plan_route_group import reserve

cache = bench["CACHE"]


def check(board, widths, routes):
    fixed = len(board["copper"])
    contacts = []
    for route in routes:
        board = reserve(board, route)
    copper = board["copper"]
    drills = union_all([shape(h) for h in board["holes"]])
    geom = [shape(c).difference(drills) for c in copper]
    roots = list(range(len(copper)))

    def root(i):
        while roots[i] != i:
            i = roots[i]
        return i

    for i,j in STRtree(geom).query(geom, predicate="intersects").T:
        a,b = copper[i],copper[j]
        if i >= j or not set(a["layers"]).intersection(b["layers"]):
            continue
        if a["net"] != b["net"]:
            contacts.append(dict(ids=[a["id"],b["id"]],nets=[a["net"],b["net"]],fixed=bool(j<fixed)))
            continue
        roots[root(i)] = root(j)
    counts = Counter()
    for net in widths:
        group = [i for i,c in enumerate(copper) if c["net"] == net]
        if len({root(i) for i in group}) != 1 or any(geom[i].is_empty for i in group):
            raise ValueError(("open",net))
        counts[net] = sum(copper[i]["kind"] == "pad" for i in group)
    return dict(counts),contacts


def merge():
    files = ["run","mm","mm2"]
    batches = [{r["blob"]:r for r in map(json.loads,(cache/(f+".jsonl")).read_bytes().splitlines())} for f in files]
    for m in map(json.loads,(bench["ROOT"]/"benchmarks/hardware/boards.jsonl").read_bytes().splitlines()):
        if m["split"] != "development" or not m["path"].endswith(".brd"):
            continue
        rows = [batch[m["blob"]] for batch in batches]
        runs = [v for row in rows for v in row.pop("runs",[])]
        row = rows[0]
        if any(x != row for x in rows) or row["sha256"] != m["sha256"]:
            raise ValueError(m["repo"])
        if not row.get("blocked"):
            if [v["mode"] for v in runs] != ["baseline","adaptive","pin-first","pin-pair","makermind","mm2"]:
                raise ValueError("Unexpected mode set")
            row["runs"] = runs
            for v in runs:
                if v["status"] != "CANDIDATE":
                    continue
                b,r = bench["prepare"](m,{})
                routes = json.loads((cache/(v["planHash"]+".json")).read_bytes())
                if bench["fingerprint"](routes) != v["planHash"]:
                    raise ValueError("Geometry mismatch")
                linked,contacts = check(b,r["widths"],routes)
                if linked != v["metrics"]["physicallyLinkedPads"] or sum(linked.values()) != row["coverage"]["requestedPads"]:
                    raise ValueError("Pad count mismatch")
                v["geometryAudit"] = dict(nets=len(linked),pads=sum(linked.values()),contacts=contacts,review=bool(contacts))
        print(json.dumps(row,ensure_ascii=False))


if __name__ == "__main__":
    merge()

