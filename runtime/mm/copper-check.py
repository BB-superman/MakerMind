# MIT License
# 
# Copyright (c) 2026 Soren Qin
# 
# Permission is hereby granted, free of charge, to any person obtaining a copy
# of this software and associated documentation files (the "Software"), to deal
# in the Software without restriction, including without limitation the rights
# to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
# copies of the Software, and to permit persons to whom the Software is
# furnished to do so, subject to the following conditions:
# 
# The above copyright notice and this permission notice shall be included in all
# copies or substantial portions of the Software.
# 
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
# IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
# FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
# AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
# LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
# OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
# SOFTWARE.
# islands adapted from v0id-byte/lceda-pcb-automation lib/pcbgeo.py @ 8edf100a
import json
import math
import heapq
import sys
from shapely import Point, LineString, box, STRtree
from shapely.affinity import rotate


def islands(objs, net):
    """Union-find of same-net copper that touches on a shared layer, biggest (by pad count) first.

    Geometric only: LCEDA's DRC is stricter (a track end that stops mid-segment on another track
    or on a via is NOT connected for DRC). Treat DRC as the truth, this as a fast pre-check.
    """
    o = [x for x in objs if x['net'] == net]
    par = list(range(len(o)))

    def f(i):
        while par[i] != i:
            par[i] = par[par[i]]
            i = par[i]
        return i
    tree = STRtree([x['shape'] for x in o])
    for i, x in enumerate(o):
        for j in tree.query(x['shape']):
            j = int(j)
            if j <= i:
                continue
            y = o[j]
            if set(x['layers']) & set(y['layers']) and x['shape'].intersects(y['shape']):
                a, b = f(i), f(j)
                if a != b:
                    par[a] = b
    groups = {}
    for i in range(len(o)):
        groups.setdefault(f(i), []).append(o[i])
    return sorted(groups.values(), key=lambda g: (-sum(1 for x in g if x['kind'] == 'pad'), -len(g)))


def geometry(board):
    objs = []

    def add(item, kind, shape, through=False):
        objs.append(dict(id=item["id"], net=item["net"], kind=kind, shape=shape,
                         layers=[1, 2] if through else [item["layer_id"]]))

    for p in board["pads"]:
        if p["pad_shape"] != "RECT":
            raise ValueError("Only RECT pads supported")
        x, y = p["x_mm"], p["y_mm"]
        w, h = p["width_mm"]/2, p["height_mm"]/2
        add(p, "pad", rotate(box(x-w, y-h, x+w, y+h), p["angle_deg"] or 0), p["pad_type"] == "TH")
    for t in board["lines"]:
        add(t, "track", LineString([t["start_mm"], t["end_mm"]]).buffer(t["width_mm"]/2))
    for v in board["vias"]:
        add(v, "via", Point(v["x_mm"], v["y_mm"]).buffer(v["diameter_mm"]/2), True)

    return objs


def check(board):
    objs = geometry(board)
    opens, shorts = {}, []
    for net in sorted({o["net"] for o in objs if o["net"]}):
        groups = islands(objs, net)
        pads = [[o["id"] for o in group if o["kind"] == "pad"] for group in groups]
        connected = [p for p in pads if p]
        if len(connected) > 1:
            opens[net] = connected
    tree = STRtree([o["shape"] for o in objs])
    for i, a in enumerate(objs):
        for j in tree.query(a["shape"], predicate="intersects"):
            b = objs[j]
            if j > i and a["net"] != b["net"] and set(a["layers"]).intersection(b["layers"]):
                shorts.append([a["id"], a["net"], b["id"], b["net"]])
    return dict(tool="pcbgeo + Shapely", pads=len(board["pads"]), tracks=len(board["lines"]),
                opens=opens, shorts=shorts, scope="unfilled copper geometry only")



def bridges(a, b):
    x, y = a
    dx, dy = b[0]-x, b[1]-y
    length = min(abs(dx), abs(dy))
    if length == 0 or abs(abs(dx)-abs(dy)) < 1e-6:
        return [[a, b]]
    u, v = length if dx > 0 else -length, length if dy > 0 else -length
    return [[a, [x+u, y+v], b], [a, [b[0]-u, b[1]-v], b]]


def detour(start, goal, obstacles, boundary, radius, evidence):
    # Eight directions, 10 mil steps, an off-grid elbow at the destination.
    step = 0.254
    tree = STRtree([o["shape"] for o in obstacles])

    def free(path):
        line = LineString(path)
        return boundary.covers(line) and not len(tree.query(
            line, predicate="dwithin", distance=radius + 0.254001))

    queue = [(math.dist(start, goal), 0, tuple(start), (), [start])]
    costs = {}
    evidence["expanded"] = 0
    while queue and evidence["expanded"] < 5000:
        _, cost, point, incoming, path = heapq.heappop(queue)
        if cost > costs.get((point, incoming), math.inf):
            continue
        evidence["expanded"] += 1

        def forward(dx, dy):
            return not incoming or dx*incoming[0] + dy*incoming[1] > 0

        if math.dist(point, goal) < 1e-7:
            return path
        if math.dist(point, goal) <= 3*step:
            for tail in bridges(point, goal):
                if forward(tail[1][0]-point[0], tail[1][1]-point[1]) and free(tail):
                    return path + tail[1:]
        for dx, dy in [(1,0),(1,1),(0,1),(-1,1),(-1,0),(-1,-1),(0,-1),(1,-1)]:
            if not forward(dx, dy):
                continue
            target = (round(point[0]+dx*step, 6), round(point[1]+dy*step, 6))
            heading = (dx, dy)
            turn = incoming != heading
            score = cost + step*math.hypot(dx, dy) + (0.4 if incoming and turn else 0)
            key = (target, heading)
            if score >= costs.get(key, math.inf) or not free([point, target]):
                continue
            costs[key] = score
            route = (path if turn else path[:-1]) + [target]
            heapq.heappush(queue, (score+1.35*math.dist(target, goal), score, target, heading, route))
    return None


def repair(board, pair=None):
    # Only join two isolated groups on the top layer of a generated carrier.
    report = check(board)
    attempts, tracks = [], []
    if report["shorts"]:
        return dict(attempts=[], tracks=[], stopped="short")
    for net, groups in ([pair] if pair else report["opens"].items()):
        if len(groups) != 2:
            continue
        pads = {p["id"]: [p["x_mm"], p["y_mm"]] for p in board["pads"]
                if p["net"] == net and p["layer_id"] == 1}
        paths = [path for a in groups[0] for b in groups[1] if a in pads and b in pads
                 for path in bridges(pads[a], pads[b])]
        width = 20 if net in ("GND", "3V3") else 10
        obstacles = [o for o in geometry(board) if o["net"] != net and 1 in o["layers"]]
        radius = width * 0.0254 / 2
        bounds = board.get("bounds_mm")
        boundary = box(*bounds).buffer(-radius-0.3048) if bounds else None
        # Penalize acute junctions with copper already leaving either pad.
        def rank(path):
            acute = 0
            for origin, tip in [(path[0],path[1]), (path[-1],path[-2])]:
                for line in board["lines"]:
                    if line["net"] != net or line["layer_id"] != 1:
                        continue
                    x, y = line["start_mm"], line["end_mm"]
                    if origin == y:
                        x, y = y, x
                    if origin == x and sum((a-b)*(c-b) for a,b,c in zip(tip,origin,y)) > 1e-8:
                        acute += 1
            return acute, LineString(path).length
        ordered = sorted(paths, key=rank)
        direct = ordered[:2 if bounds else 3]
        for index in range(len(direct) + int(bool(bounds and ordered))):
            search = index == len(direct)
            attempt = dict(net=net, clearance_mil=10, strategy="astar" if search else "direct")
            attempts.append(attempt)
            if search:
                path = detour(ordered[0][0], ordered[0][-1], obstacles, boundary, radius, attempt)
                if not path:
                    attempt["blocked"] = ["no path within search budget"]
                    continue
            else:
                path = direct[index]
            trace = LineString(path).buffer(radius)
            blocked = [o["id"] for o in obstacles if trace.distance(o["shape"]) < 0.254]
            if bounds and not boundary.covers(LineString(path)):
                blocked.append("board edge")
            attempt.update(path_mm=path, blocked=blocked)
            if blocked:
                continue
            lines = [dict(id=f"repair-{len(attempts)}-{i}", net=net, layer_id=1,
                          start_mm=a, end_mm=b, width_mm=width*0.0254)
                     for i, (a, b) in enumerate(zip(path, path[1:]))]
            trial = dict(board, lines=board["lines"] + lines)
            after = check(trial)
            attempt["after"] = after
            if not after["shorts"] and len(after["opens"].get(net, [])) < len(report["opens"][net]):
                tracks.append(dict(net=net, layer=1, width=width,
                                   points=[[round(c/0.0254, 6) for c in pt] for pt in path]))
                board = trial
                break
    return dict(attempts=attempts, tracks=tracks)


def underpass(board, net, start, goal):
    """Fan out to two through vias and cross on the bottom. All dimensions in mm."""
    objects = geometry(board)
    width = 20 if net in ("3V3", "GND") else 10
    radius = width * 0.0127
    outline = box(*board["bounds_mm"])
    boundary = outline.buffer(-0.3048-radius)
    via_area = outline.buffer(-0.6096)
    top, bottom = [
        STRtree([o["shape"] for o in objects if o["net"] != net and layer in o["layers"]])
        for layer in (1, 2)]
    holes = STRtree([o["shape"] for o in objects if o["kind"] != "track" or o["net"] != net])

    def clear(tree, path):
        line = LineString(path)
        return boundary.covers(line) and not len(tree.query(
            line, predicate="dwithin", distance=radius+0.254001))

    def exits(origin):
        for dx, dy in [(1,0),(0,1),(-1,0),(0,-1),(1,1),(-1,1),(-1,-1),(1,-1)]:
            for pitch in (50,60,80,100,120):
                pt = [round(v + d*pitch*0.0254, 6) for v,d in zip(origin,(dx,dy))]
                if not clear(top, [origin,pt]):
                    break
                if via_area.covers(Point(pt)) and not len(holes.query(
                        Point(pt), predicate="dwithin", distance=0.558801)):
                    yield pt
                    break

    def mil(pt):
        return [round(c/0.0254,6) for c in pt]

    candidates = []
    for a in exits(start):
        for b in exits(goal):
            if math.dist(a,b) < 0.864:
                continue
            for path in bridges(a,b):
                if clear(bottom, path):
                    length = math.dist(start,a)+LineString(path).length+math.dist(b,goal)
                    candidates.append((length, path))
    if not candidates:
        return None
    _, path = min(candidates)
    a,b = path[0],path[-1]
    tracks = [dict(net=net, layer=layer, width=width, points=list(map(mil,pts)))
              for layer,pts in [(1,[start,a]),(2,path),(1,[b,goal])]]
    vias = [dict(net=net,at=mil(pt),diameter=24,drill=12) for pt in (a,b)]
    return tracks, vias


def apply_copper(board, tracks, vias):
    lines = list(board["lines"])
    holes = list(board["vias"])
    for track in tracks:
        path = [[round(v*0.0254,6) for v in pt] for pt in track["points"]]
        for a,b in zip(path,path[1:]):
            lines.append(dict(id=f"route-{len(lines)}", net=track["net"], layer_id=track["layer"],
                              start_mm=a, end_mm=b, width_mm=track["width"]*0.0254))
    for via in vias:
        x,y = [round(c*0.0254,6) for c in via["at"]]
        holes.append(dict(id=f"via-{len(holes)}", net=via["net"], x_mm=x,y_mm=y,
                          diameter_mm=via["diameter"]*0.0254, hole_mm=via["drill"]*0.0254))
    return dict(board,lines=lines,vias=holes)


def route_all(board, allow_vias=True):
    """Connect nearest disconnected terminals, recomputing copper islands after each edge."""
    if any(p["layer_id"] != 1 for p in board["pads"]):
        raise ValueError("Only top-side placement supported")
    if board["lines"] or board["vias"] or not board.get("bounds_mm"):
        raise ValueError("Expected a blank rectangular board")
    points = {p["id"]: (p["x_mm"], p["y_mm"]) for p in board["pads"]}
    tracks, vias, history, rejected = [], [], [], set()
    while True:
        report = check(board)
        if report["shorts"] or not report["opens"]:
            break
        pairs = sorted((math.dist(points[a], points[b]), net, a, b)
                       for net, groups in report["opens"].items()
                       for i, group in enumerate(groups) for other in groups[i+1:]
                       for a in group for b in other)
        available = [p for p in pairs if tuple(sorted(p[2:])) not in rejected]
        if available and len(rejected) < 12:
            _, net, a, b = available[0]
            result = repair(board, (net, [[a], [b]]))
            history.append(dict(net=net, pads=[a,b], attempts=result["attempts"]))
            if not result["tracks"]:
                rejected.add(tuple(sorted((a,b))))
                continue
            tracks.extend(result["tracks"])
            board = apply_copper(board,result["tracks"],[])
            rejected.clear()
            continue
        if not allow_vias:
            break
        for _,net,a,b in pairs[:12]:
            bridge = underpass(board,net,points[a],points[b])
            event = dict(net=net,pads=[a,b],strategy="underpass",accepted=False)
            history.append(event)
            if not bridge:
                continue
            trial = apply_copper(board,*bridge)
            after = check(trial)
            if after["shorts"] or len(after["opens"].get(net,[])) >= len(report["opens"][net]):
                continue
            event.update(accepted=True,vias=bridge[1])
            board = trial
            tracks.extend(bridge[0])
            vias.extend(bridge[1])
            rejected.clear()
            break
        else:
            break
    complete = not report["shorts"] and not report["opens"]
    return dict(complete=complete, tracks=tracks if complete else [], vias=vias if complete else [],
                history=history, report=report)


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf8") as source:
        board = json.load(source)
    print(json.dumps(route_all(board, "--top-only" not in sys.argv) if "--route" in sys.argv else repair(board) if "--repair" in sys.argv else check(board)))
