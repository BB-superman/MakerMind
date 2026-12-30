"""Read-only two-layer GND diagnostic. Usage: ground-analysis.py PCB1.epcb2 [routing-input.json]."""
import json
import math
import runpy
import sys
from pathlib import Path

from shapely import Polygon, LineString, is_valid_reason
from shapely.ops import nearest_points

copper = runpy.run_path(str(Path(__file__).with_name("copper-check.py")))
MIL = .0254
UNIT = 10 * MIL


def points(path):
    # Signed sweep and endpoint. Consecutive coordinate pairs after L are implicit lines.
    out = [complex(*path[:2])]
    i = 2
    while i < len(path):
        if isinstance(path[i], str) and path[i] not in ("L", "ARC"):
            raise ValueError("unsupported path token "+path[i])
        arc = path[i] == "ARC"
        if arc or path[i] == "L":
            i += 1
        if arc:
            angle = math.radians(path[i])
            i += 1
        end = complex(path[i], path[i+1])
        i += 2
        if arc:
            start = out[-1]
            if start == end or not 0 < abs(angle) < math.tau:
                raise ValueError("ambiguous ARC")
            center = (start+end)/2 + 0.5j*(end-start)/math.tan(angle/2)
            # Limit chord error to 0.0001 mm.
            radius = abs(start-center)*UNIT
            step = 2*math.acos(1-min(1, .0001/radius))
            n = math.ceil(abs(angle)/step)
            for k in range(1, n):
                a = angle*k/n
                out.append(center+(start-center)*complex(math.cos(a), math.sin(a)))
        out.append(end)
    return [(p.real*UNIT, p.imag*UNIT) for p in out]


def analyze(pcb, source):
    data = json.loads(source.read_text(encoding="utf-8-sig"))
    if Path(data["source_file"]).resolve() != pcb.resolve():
        raise ValueError("routing-input source does not match PCB")
    board = dict(pads=[p for p in data["pads"] if p["net"] == "GND"], lines=[], vias=[])
    pours, fills = {}, {}
    for row in pcb.read_text(encoding="utf-8-sig").splitlines():
        if not row.strip():
            continue
        h, b = map(json.loads, row.rstrip("|").split("||", 1))
        kind = h["type"]
        if kind == "POURED":
            label, ref = json.loads(h["id"])
            if label != kind or ref in fills:
                raise ValueError("invalid POURED identity")
            fills[ref] = b["pourFill"]
        if b.get("netName") != "GND":
            continue
        if kind == "POUR":
            pours[h["id"]] = b["layerId"]
        elif kind == "LINE":
            board["lines"].append(dict(id=h["id"], net="GND", layer_id=b["layerId"],
                start_mm=[b["startX"]*MIL,b["startY"]*MIL], end_mm=[b["endX"]*MIL,b["endY"]*MIL],
                width_mm=b["width"]*MIL))
        elif kind == "VIA" and b["viaType"] == "NORMAL":
            board["vias"].append(dict(id=h["id"], net="GND", x_mm=b["centerX"]*MIL,
                                      y_mm=b["centerY"]*MIL, diameter_mm=b["viaDiameter"]*MIL))
        else:
            raise ValueError("unsupported GND object "+kind)
    if set(pours.values()) != {1, 2} or not board["pads"]:
        raise ValueError("missing GND pours or pads")
    objs = copper["geometry"](board)
    count = {"fill":0, "spoke":0}
    for ref, layer in pours.items():
        if not any(f["fill"] for f in fills.get(ref, [])):
            raise ValueError("missing fill "+ref)
        for f in fills[ref]:
            paths = [points(p) for p in f["path"]]
            if f["fill"] and f["strokeWidth"] == 0:
                for ring in paths:
                    if math.dist(ring[0], ring[-1]) >= 1e-10:
                        raise ValueError("open copper ring")
                    ring[-1] = ring[0]
                shape = Polygon(paths[0], paths[1:])
                kind = "fill"
            elif not f["fill"] and f["strokeWidth"] > 0 and len(paths) == 1:
                shape = LineString(paths[0]).buffer(f["strokeWidth"]*UNIT/2, quad_segs=64)
                kind = "spoke"
            else:
                raise ValueError("unsupported pour style")
            if not shape.is_valid or shape.is_empty:
                raise ValueError(f["id"]+" "+is_valid_reason(shape))
            count[kind] += 1
            objs.append(dict(kind=kind, net="GND", id=f["id"], shape=shape, layers=[layer]))
    groups = copper["islands"](objs, "GND")
    islands = []
    for group in groups:
        item = dict(pads=[o["id"] for o in group if o["kind"] == "pad"],
                    fills=[o["id"] for o in group if o["kind"] == "fill"],
                    layers=sorted({l for o in group for l in o["layers"]}), objects=len(group))
        if group is not groups[0]:
            pairs = ((a,b) for a in group for b in groups[0] if set(a["layers"]) & set(b["layers"]))
            pair = min(pairs, key=lambda p:p[0]["shape"].distance(p[1]["shape"]), default=None)
            if pair:
                a,b = pair
                u,v = nearest_points(a["shape"],b["shape"])
                item.update(gapToMainMm=u.distance(v), closestMm=[[u.x,u.y],[v.x,v.y]])
        islands.append(item)
    return dict(status="disconnected" if len(groups)>1 else "geometrically-connected",
                productionEligible=False, count=count, padCount=len(board["pads"]),
                islandCount=len(groups), isolatedPads=[g[0]["id"] for g in groups
                    if len(g)==1 and g[0]["kind"]=="pad"], islands=islands)


if __name__ == "__main__":
    try:
        pcb = Path(sys.argv[1])
        src = Path(sys.argv[2]) if len(sys.argv)>2 else pcb.parents[2]/"routing-input.json"
        report = analyze(pcb, src)
    except Exception as exc:
        report = dict(status="unknown", productionEligible=False, reason=str(exc))
    print(json.dumps(report))
    sys.exit(2 if report["status"] == "unknown" else 0)
