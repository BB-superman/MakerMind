"""Replay report 84 unchanged, restricted to held-out validation EAGLE families."""
import hashlib
import json
import runpy
import sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CACHE = ROOT / "local-data/whole-eagle"
MODES = ("baseline", "adaptive", "pin-first", "pin-pair", "makermind", "mm2")
api = runpy.run_path(str(HERE / "index-public-boards.py"))["api"]


def fetch(m):
    path = CACHE / (m["blob"] + ".brd")
    if not path.exists():
        raw = api(f"repos/{m['repo']}/git/blobs/{m['blob']}", True)
        if hashlib.sha256(raw).hexdigest() != m["sha256"]:
            raise ValueError("source hash mismatch")
        path.write_bytes(raw)
    if hashlib.sha256(path.read_bytes()).hexdigest() != m["sha256"]:
        raise ValueError("cache mismatch")
    print("verified", m["repo"], file=sys.stderr, flush=True)


def execute(m, mode):
    audit = runpy.run_path(str(HERE / "audit-eagle-dev.py"))
    bench = audit["bench"]
    row = {k: m[k] for k in ("repo","family","blob","sha256","tier","pads","layers","split")}
    try:
        board, req = bench["prepare"](m, row)
    except Exception as exc:
        row["blocked"] = str(exc)
        return row, None
    run = bench["run"](board, req, mode)
    if run["status"] == "CANDIDATE":
        try:
            routes = json.loads((CACHE / (run["planHash"] + ".json")).read_bytes())
            if bench["fingerprint"](routes) != run["planHash"]:
                raise ValueError("geometry mismatch")
            linked, contacts = audit["check"](board, req["widths"], routes)
            if linked != run["metrics"]["physicallyLinkedPads"] or sum(linked.values()) != row["coverage"]["requestedPads"]:
                raise ValueError("pad coverage mismatch")
            run["geometryAudit"] = dict(nets=len(linked), pads=sum(linked.values()), contacts=contacts, review=bool(contacts))
        except Exception as exc:
            run.update(status="audit_failed", error=str(exc))
    return row, run


def main():
    records = [json.loads(line) for line in (ROOT/"benchmarks/hardware/boards.jsonl").read_bytes().splitlines()]
    validation = [m for m in records if m["split"] == "validation" and m["path"].lower().endswith(".brd")]
    for key in ("family", "sha256", "blob"):
        other = {m[key] for m in records if m["split"] != "validation"}
        if any(m[key] in other for m in validation):
            raise ValueError("split leakage: " + key)
    if not (CACHE/"scripts/benchmark_board_corpus.py").is_file():
        raise FileNotFoundError("First run scripts/fetch-eagle-dev.py to populate the report 84 solver cache")
    with ThreadPoolExecutor(max_workers=4) as network:
        list(network.map(fetch, validation))
    rows, outputs = {}, {}
    with ProcessPoolExecutor(max_workers=4) as pool:
        jobs = {pool.submit(execute, m, mode): (m["blob"], mode) for mode in MODES for m in validation}
        for job in as_completed(jobs):
            key, mode = jobs[job]
            row, run = job.result()
            if rows.setdefault(key, row) != row:
                raise ValueError("mixed inputs: " + key)
            outputs[key,mode] = run
            print(row["repo"], mode, run["status"] if run else row["blocked"], file=sys.stderr, flush=True)
    for m in validation:
        key = m["blob"]
        row = rows[key]
        if "blocked" not in row:
            row["runs"] = [outputs[key,mode] for mode in MODES]
        print(json.dumps(row, ensure_ascii=False))


if __name__ == "__main__":
    main()
