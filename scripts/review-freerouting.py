"""Read-only check of Freerouting C3 SES against the original complete placement."""
from pathlib import Path
import hashlib, json, re, runpy, sys
from shapely.geometry import box

copper = runpy.run_path(str(Path(__file__).resolve().parents[1] / "runtime/mm/copper-check.py"))


def scopes(text):
    stack = [[]]
    for token in re.findall(r'"[^"]*"|[()]|[^()\s"]+', text):
        if token == "(":
            stack.append([])
        elif token == ")":
            group = stack.pop()
            stack[-1].append(group)
        else:
            stack[-1].append(token.strip('"'))
    if len(stack) != 1 or len(stack[0]) != 1:
        raise ValueError("Malformed SES")
    return stack[0][0]


def children(group, name):
    return [x for x in group if isinstance(x, list) and x[0] == name]


def one(group, name):
    item, = children(group, name)
    return item


def review(source, folder):
    read = lambda name: (folder / name).read_bytes()
    sha = lambda data: hashlib.sha256(data).hexdigest()
    manifest = json.loads(read("mapping.json"))
    if manifest["inputSha256"] != sha(source.read_bytes()) or manifest["dsnSha256"] != sha(read("C3Climate.dsn")):
        raise ValueError("Input mismatch")
    board = json.loads(source.read_bytes())
    ses = read("C3Climate.ses")
    root = scopes(ses.decode("utf8"))
    placement, routes = one(root, "placement"), one(root, "routes")
    scale = manifest["sesUnitsPerMm"]
    for scope in [placement, routes]:
        if one(scope, "resolution")[1:] != ["um", str(scale // 1000)]:
            raise ValueError("SES scale mismatch")
    origins = {}
    for p in board["pads"]:
        origins.setdefault(p["designator"], (p["x_mm"], p["y_mm"]))
    for component in children(placement, "component"):
        _, ref, x, y, side, angle, *_ = one(component, "place")
        expected = origins.pop(ref)
        if side != "front" or float(angle) or any(abs(float(a)/scale-b) > .00002 for a,b in zip((x,y),expected)):
            raise ValueError("Placement changed "+ref)
    if origins:
        raise ValueError("Components missing")
    spec = manifest["rules"]["via"]
    via = one(one(routes, "library_out"), "padstack")
    circles = [one(shape, "circle") for shape in children(via, "shape")]
    if via[1] != spec["name"] or {c[1] for c in circles} != {"F.Cu","B.Cu"} or any(
            abs(float(c[2])/scale - spec["diameterMil"]*.0254) > .00001 for c in circles):
        raise ValueError("Via mismatch")
    nets = {p["net"] for p in board["pads"] if p["net"]}
    wires = 0
    for node in one(routes,"network_out")[1:]:
        tag, net, *items = node
        if tag != "net" or net not in nets:
            raise ValueError("Unknown net "+net)
        for item in items:
            if item[0] == "wire":
                wires += 1
                _, layer, width, *points = one(item,"path")
                width = float(width)/scale
                if len(points)<4 or len(points)%2 or width+.000001 < (.508 if net in ("GND","3V3") else .254):
                    raise ValueError("Invalid path or narrowed trace "+net)
                pts = [(float(x)/scale,float(y)/scale) for x,y in zip(points[::2],points[1::2])]
                for a,b in zip(pts,pts[1:]):
                    board["lines"].append(dict(id="L"+str(len(board["lines"])), net=net,
                        layer_id={"F.Cu":1,"B.Cu":2}[layer], width_mm=width,start_mm=a,end_mm=b))
            elif item[0] == "via" and item[1] == spec["name"]:
                board["vias"].append(dict(id="V"+str(len(board["vias"])), net=net,
                    x_mm=float(item[2])/scale,y_mm=float(item[3])/scale,diameter_mm=spec["diameterMil"]*.0254))
            else:
                raise ValueError("Unexpected SES item "+item[0])
    objs = copper["geometry"](board)
    report = copper["check"](board,objs)
    antenna = copper["keepouts"](board)
    inner = box(*board["bounds_mm"]).buffer(-manifest["rules"]["edgeMil"]*.0254)
    gap = manifest["rules"]["appliedClearanceMil"]*.0254
    conflicts = []
    for i,a in enumerate(objs):
        for b in objs[:i]:
            if (a["net"] and a["net"] == b["net"]) or not set(a["layers"]).intersection(b["layers"]):
                continue
            dist = a["shape"].distance(b["shape"])
            if dist < gap - 1e-6:
                conflicts.append([a["id"],b["id"],round(dist,6)])
    report.update(sesSha256=sha(ses),nets=len(nets),wires=wires,vias=len(board["vias"]),clearanceMm=gap,
        clearanceConflicts=conflicts,unconnected=sum(len(parts)-1 for parts in report["opens"].values()),
        edge=[o["id"] for o in objs if not inner.covers(o["shape"])],
        antenna=[o["id"] for o in objs if any(zone["shape"].intersects(o["shape"]) for zone in antenna)],
        productionEligible=False)
    return report


if __name__ == "__main__":
    print(json.dumps(review(Path(sys.argv[1]),Path(sys.argv[2])),indent=2))
