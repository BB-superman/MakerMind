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
import time
import hashlib
import sys
from shapely import Point, LineString, box, STRtree
from shapely.affinity import rotate
from shapely.ops import nearest_points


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
        x, y = p["x_mm"], p["y_mm"]
        w, h = p["width_mm"]/2, p["height_mm"]/2
        if p["pad_shape"] == "RECT":
            shape = box(x-w, y-h, x+w, y+h)
        elif p["pad_shape"] in ("OVAL", "CIRCLE"):
            dx, dy = max(0, w-h), max(0, h-w)
            spine = LineString([(x-dx,y-dy), (x+dx,y+dy)]) if dx or dy else Point(x,y)
            shape = spine.buffer(min(w,h), quad_segs=64)
        else:
            raise ValueError("Unsupported pad shape: " + str(p["pad_shape"]))
        angle = p.get("angle_deg") or 0
        add(p, "pad", rotate(shape, angle, origin=(x,y)) if angle else shape,
            p.get("pad_type") == "TH" or p["layer_id"] == 12)
    for t in board["lines"]:
        add(t, "track", LineString([t["start_mm"], t["end_mm"]]).buffer(t["width_mm"]/2))
    for v in board["vias"]:
        add(v, "via", Point(v["x_mm"], v["y_mm"]).buffer(v["diameter_mm"]/2), True)

    return objs


def keepouts(board):
    return [dict(id=f"keepout-{i}", net=None, kind="keepout", shape=box(*rect), layers=[1, 2])
            for i, rect in enumerate(board.get("keepouts_mm", []))]


def check(board, objs=None):
    if objs is None:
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



def clean_path(points):
    path = []
    for pt in points:
        if path and math.dist(pt,path[-1]) < 1e-7:
            continue
        if len(path)>1:
            a,b = path[-2:]
            if abs(math.dist(a,b)+math.dist(b,pt)-math.dist(a,pt)) < 1e-11:
                path.pop()
        path.append(pt)
    return path


def legal_diagonals(path):
    return all(min(abs(a[0]-b[0]),abs(a[1]-b[1])) < 1e-6 or math.dist(a,b)<=3.0
               for a,b in zip(path,path[1:]))


def bridges(a, b, plane=False):
    x, y = a
    dx, dy = b[0]-x, b[1]-y
    length = min(abs(dx), abs(dy))
    if plane and length > 1e-7:
        cut = min(length,0.508)
        u,v = math.copysign(cut,dx),math.copysign(cut,dy)
        options = [[a,[b[0]-u,y],[b[0],y+v],b],[a,[x,b[1]-v],[x+u,b[1]],b]]
        return [p for p in map(clean_path,options+bridges(a,b)) if legal_diagonals(p)]
    if length == 0 or abs(abs(dx)-abs(dy)) < 1e-6:
        return [[a, b]]
    u, v = length if dx > 0 else -length, length if dy > 0 else -length
    return [[a, [x+u, y+v], b], [a, [b[0]-u, b[1]-v], b]]


def detour(start, goal, obstacles, boundary, radius, evidence, budget=5000, plane=False):
    # Eight directions, 10 mil steps, an off-grid elbow at the destination.
    step = 0.254
    tree = STRtree([o["shape"] for o in obstacles])

    def free(path):
        line = LineString(path)
        return boundary.covers(line) and not len(tree.query(
            line, predicate="dwithin", distance=radius + 0.254001))

    evidence["expanded"] = 0
    if any(len(tree.query(Point(p), predicate="dwithin", distance=radius+0.254001)) for p in (start,goal)):
        return None
    queue = [(math.dist(start, goal), 0, tuple(start), (), [start])]
    costs = {}
    while queue and evidence["expanded"] < budget:
        _, cost, point, incoming, path = heapq.heappop(queue)
        if cost > costs.get((point, incoming), math.inf):
            continue
        evidence["expanded"] += 1

        def forward(dx, dy):
            return not incoming or dx*incoming[0] + dy*incoming[1] > 0

        if math.dist(point, goal) < 1e-7:
            return path
        if math.dist(point, goal) <= 3*step:
            for tail in bridges(point, goal, plane):
                if forward(tail[1][0]-point[0], tail[1][1]-point[1]) and free(tail):
                    candidate = clean_path(path+tail[1:])
                    if not plane or legal_diagonals(candidate):
                        return candidate
        for dx, dy in [(1,0),(1,1),(0,1),(-1,1),(-1,0),(-1,-1),(0,-1),(1,-1)]:
            if not forward(dx, dy):
                continue
            target = (round(point[0]+dx*step, 6), round(point[1]+dy*step, 6))
            heading = (dx, dy)
            turn = incoming != heading
            score = cost + step*math.hypot(dx, dy) + (0.4 if incoming and turn else 0)
            if plane and dx and dy:
                if not turn and math.dist(path[-2],target)>3.0:
                    continue
                score += 0.16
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
        if net=="GND" and board.get("ground_plane")=="GND":
            continue
        if len(groups) != 2:
            continue
        pads = {p["id"]: [p["x_mm"], p["y_mm"]] for p in board["pads"]
                if p["net"] == net and p["layer_id"] in (1, 12)}
        paths = [path for a in groups[0] for b in groups[1] if a in pads and b in pads
                 for path in bridges(pads[a], pads[b])]
        width = 20 if net in ("GND", "3V3") else 10
        obstacles = [o for o in geometry(board) + keepouts(board) if o["net"] != net and 1 in o["layers"]]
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
            trace = LineString(path)
            blocked = [o["id"] for o in obstacles if trace.distance(o["shape"]) < radius + 0.254001]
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


def underpass(board, net, start, goal, objects=None, evidence=None, budget=0):
    """Fan out to two through vias and cross on the bottom. All dimensions in mm."""
    plane = board.get("ground_plane")=="GND"
    if plane and net=="GND":
        return None
    if objects is None:
        objects = geometry(board) + keepouts(board)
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
                if (plane and not legal_diagonals([origin,pt])) or not clear(top, [origin,pt]):
                    break
                if via_area.covers(Point(pt)) and not len(holes.query(
                        Point(pt), predicate="dwithin", distance=0.558801)):
                    yield pt
                    break

    def fan(origin):
        paths = {tuple(p):[origin,p] for p in exits(origin)}
        if plane and len(paths)<2:
            for pitch in (20,40,60):
                for dx,dy in ((1,0),(0,1),(-1,0),(0,-1),(1,1),(-1,1),(-1,-1),(1,-1)):
                    bend = [round(v+d*pitch*0.0254,6) for v,d in zip(origin,(dx,dy))]
                    if not clear(top,[origin,bend]):
                        continue
                    for sign in (-1,1):
                        direction = (dx-sign*dy,dy+sign*dx)
                        for length in (30,50,70):
                            p = tuple(round(v+max(-1,min(1,d))*length*0.0254,6) for v,d in zip(bend,direction))
                            if not clear(top,[bend,p]):
                                break
                            if via_area.covers(Point(p)) and not len(holes.query(Point(p),predicate="dwithin",distance=0.558801)):
                                paths.setdefault(p,[origin,bend,list(p)])
                                if len(paths)>=5:
                                    return paths
                                break
        return paths

    def mil(pt):
        return [round(c/0.0254,6) for c in pt]

    candidates = []
    starts, goals = fan(start), fan(goal)
    if evidence is not None:
        evidence["viaExits"] = [len(starts),len(goals)]
    detours = []
    for key in starts:
        a = list(key)
        for end in goals:
            b = list(end)
            if math.dist(a,b) < 0.864:
                continue
            detours.append((LineString(starts[key]).length+math.dist(a,b)+LineString(goals[end]).length,a,b))
            for path in bridges(a,b,plane):
                if clear(bottom, path):
                    length = LineString(starts[key]).length+LineString(path).length+LineString(goals[end]).length
                    if plane:
                        length += sum(math.dist(p,q) for p,q in zip([start]+path,path+[goal])
                                      if min(abs(p[0]-q[0]),abs(p[1]-q[1]))>1e-6)
                    candidates.append((length, path))
    if not candidates and detours and budget and evidence is not None:
        _,a,b = min(detours)
        obstacles = [o for o in objects if o["net"] != net and 2 in o["layers"]]
        path = detour(a, b, obstacles, boundary, radius, evidence, budget, plane)
        if path and clear(bottom,path):
            candidates.append((LineString(path).length,path))
    if not candidates:
        return None
    _, path = min(candidates,key=lambda item:item[0])
    a,b = path[0],path[-1]
    tracks = [dict(net=net, layer=layer, width=width, points=list(map(mil,pts)))
              for layer,pts in [(1,starts[tuple(a)]),(2,path),(1,goals[tuple(b)][::-1])]]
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


TRACE_LIMIT, UNDERPASS_LIMIT = 4800, 4800
TRACE_EDGE, UNDERPASS_EDGE = 1200, 2400


def _route_once(board, allow_vias, rescue, ground_last, previous=None):
    """Shortest terminal pairs first. Only return copper for a fully connected board."""
    if board["lines"] or board["vias"] or not board.get("bounds_mm"):
        raise ValueError("Expected a blank rectangular board")
    pads = board["pads"]
    tracks, vias, history = [], [], []
    objects = geometry(board)
    zones = keepouts(board)
    report = check(board, objects)

    def fail(reason):
        return dict(complete=False, tracks=[], vias=[], history=history, reason=reason, report=report)

    if any(p["layer_id"] not in (1, 12) for p in pads):
        return fail("unsupported pad layer")
    points = {p["id"]: (p["x_mm"], p["y_mm"]) for p in pads}
    if len(points) != len(pads):
        return fail("duplicate pad id; assign unique physical terminal ids")
    if report["shorts"]:
        return fail("input pad short")
    if not any(p["net"] for p in pads):
        return fail("no named terminals")
    if len({points[p["id"]] for p in pads if p["net"]}) != sum(bool(p["net"]) for p in pads):
        return fail("coincident pad centres; physical terminal review required")
    through = {o["id"] for o in objects if 2 in o["layers"]}
    outline = box(*board["bounds_mm"])
    # Adding copper never frees an already blocked direct path. Reuse the
    # physical endpoint list instead of restarting every failed net each turn.
    plane = board.get("ground_plane")=="GND"
    pending = report["opens"].copy()
    if plane:
        pending.pop("GND",None)
    pairs = sorted((math.dist(points[a], points[b]), net, a, b)
                   for net, groups in pending.items()
                   for i, group in enumerate(groups) for other in groups[i+1:]
                   for a in group for b in other)
    rejected = []
    blocked = {}
    pad_objects = objects + zones
    pad_tree = STRtree([o["shape"] for o in pad_objects])
    terminals = {}
    offsets = {}
    conflicts = []
    for o in objects:
        net, key = o["net"], o["id"]
        if net not in pending:
            continue
        centre = Point(points[key])
        radius = (20 if net in ("GND", "3V3") else 10)*0.0127
        for j in pad_tree.query(centre, predicate="dwithin", distance=radius+0.254001):
            other = pad_objects[j]
            if net == other["net"]:
                continue
            for layer in set(o["layers"]) & set(other["layers"]):
                gap = (centre.distance(other["shape"]) - radius)/0.0254
                blocked.setdefault((key, layer), []).append(dict(
                    obstacle=other["id"], clearance_mil=round(gap,4)))
                terminals.setdefault((key,layer), []).append(other)
        for layer in o["layers"]:
            pin = key, layer
            if pin not in blocked:
                continue
            details = blocked[pin]
            normals = []
            for other in terminals[pin]:
                closest = nearest_points(centre, other["shape"])[1]
                gap = centre.distance(closest)
                if gap:
                    normals.append(((centre.x-closest.x)/gap, (centre.y-closest.y)/gap, gap))
            opposed = any(x*u+y*v < -0.95 for x,y,_ in normals for u,v,_ in normals)
            info = dict(pad=key, layer=layer, net=net, obstacles=details,
                        constraint="bilateral" if opposed else "single-sided" if len(details)==1 else "multiple")
            conflicts.append(info)
            if opposed:
                # Probe both ends of the long axis. The circular track end
                # must retain at least 40% radius overlap beyond the pad edge.
                x0,y0,x1,y1 = o["shape"].bounds
                axis = 1 if y1-y0 >= x1-x0 else 0
                for sign in (-1,1):
                    xy = list(points[key])
                    xy[axis] = round(((x0,y0) if sign<0 else (x1,y1))[axis]+sign*radius*0.56,6)
                    pt = Point(xy)
                    if pt.distance(o["shape"]) > radius*0.6 or not outline.buffer(-radius-0.3048).covers(pt):
                        continue
                    near = pad_tree.query(pt, predicate="dwithin", distance=radius+0.254001)
                    if any(pad_objects[i]["net"] != net and layer in pad_objects[i]["layers"] for i in near):
                        continue
                    offsets[pin] = tuple(xy)
                    info["offset_mm"] = xy
                    del blocked[pin]
                    break
                continue
            if len(details) != 1 or not normals:
                continue
            dx,dy,gap = normals[0]
            # Offset away from one neighbouring pin only. The round end must
            # continue to overlap the owning pad by at least half its radius.
            for extra in (0.005,0.0254,0.0508):
                move = radius+0.254-gap+extra
                xy = round(centre.x+dx*move,6), round(centre.y+dy*move,6)
                pt = Point(xy)
                if pt.distance(o["shape"]) > radius/2 or not outline.buffer(-radius-0.3048).covers(pt):
                    continue
                near = pad_tree.query(pt, predicate="dwithin", distance=radius+0.254001)
                if any(pad_objects[i]["net"] != net and layer in pad_objects[i]["layers"] for i in near):
                    continue
                offsets[pin] = xy
                info["offset_mm"] = xy
                del blocked[pin]
                break
    remaining = {net: TRACE_LIMIT for net in pending}
    # Reserve constrained exits before routing longer, less constrained nets.
    first = {}
    for row in pairs:
        if not any((key,1) in blocked for key in row[2:]):
            for key in row[2:]:
                if (key,1) in offsets:
                    first.setdefault(key, row)
    # Connect the middle pin of a fine-pitch three-pin row before its
    # neighbours can join across its escape channel.
    middle = set()
    for length, net, a, b in pairs:
        if length > 2.54:
            break
        line = LineString([points[a], points[b]])
        for i in pad_tree.query(line, predicate="intersects"):
            o = pad_objects[i]
            if o["kind"] == "pad" and o["net"] and o["net"] != net:
                middle.add(o["id"])
    for row in pairs:
        if row[0] > 2.54:
            break
        if not any((key,1) in blocked for key in row[2:]):
            for key in row[2:]:
                if key in middle:
                    first.setdefault(key,row)
    priority = set(first.values())
    urgent = {}
    if rescue:
        for row in pairs:
            if not any((key,1) in blocked for key in row[2:]):
                for key in row[2:]:
                    if key in rescue:
                        urgent.setdefault(key,row)
    early = set(urgent.values())
    if previous:
        for net, groups in previous:
            island = {k:i for i,g in enumerate(groups) for k in g}
            for row in pairs:
                if row[1]==net and island.get(row[2]) != island.get(row[3]) and not any((k,1) in blocked for k in row[2:]):
                    early.add(row)
                    break
    deferred = ("GND",) if ground_last else ("GND","3V3")
    pairs.sort(key=lambda row: (row not in early, row not in priority, row[1] in deferred))

    def connected(net, a, b):
        return net not in pending or any(a in g and b in g for g in pending[net])

    def accept(net, paths, holes):
        nonlocal board
        trial = apply_copper(board, paths, holes)
        new = geometry(dict(pads=[], lines=trial["lines"][len(board["lines"]):],
                            vias=trial["vias"][len(board["vias"]):]))
        for item in new:
            if any(item["shape"].distance(zone["shape"]) < 0.254 for zone in zones):
                return False
        groups = [[o["id"] for o in group if o["kind"] == "pad"]
                  for group in islands(objects + new, net)]
        groups = [group for group in groups if group]
        if len(groups) >= len(pending[net]):
            return False
        if len(groups) == 1:
            del pending[net]
        else:
            pending[net] = groups
        board = trial
        objects.extend(new)
        tracks.extend(paths)
        vias.extend(holes)
        return True

    via_budget = {net:UNDERPASS_LIMIT for net in pending}
    def cross(net,a,b):
        event = dict(net=net,pads=[a,b],strategy="underpass",accepted=False)
        bridge = underpass(board,net,offsets.get((a,1),points[a]),offsets.get((b,1),points[b]),
                           objects+zones,event,min(via_budget[net],UNDERPASS_EDGE))
        via_budget[net] -= event.get("expanded",0)
        history.append(event)
        if bridge and accept(net,*bridge):
            event.update(accepted=True,vias=bridge[1])

    for distance, net, a, b in pairs:
        if connected(net, a, b):
            continue
        attempts = []
        history.append(dict(net=net, pads=[a,b], attempts=attempts))
        width = 20 if net in ("GND", "3V3") else 10
        radius = width*0.0127
        boundary = outline.buffer(-radius-0.3048)
        done = False
        for layer in ([1,2] if allow_vias and a in through and b in through else [1]):
            start, goal = offsets.get((a,layer), points[a]), offsets.get((b,layer), points[b])
            event = dict(strategy="direct", layer=layer, clearance_mil=10)
            attempts.append(event)
            pins = [key for key in (a,b) if (key,layer) in blocked]
            if pins:
                event["blocked"] = pins
                continue
            obstacles = [o for o in objects if o["net"] != net and layer in o["layers"]] + zones
            tree = STRtree([o["shape"] for o in obstacles])
            def clear(path):
                line = LineString(path)
                return boundary.covers(line) and not len(tree.query(
                    line, predicate="dwithin", distance=radius+0.254001))
            if any(not boundary.covers(Point(p)) or len(tree.query(
                    Point(p), predicate="dwithin", distance=radius+0.254001)) for p in (start,goal)):
                event["blocked"] = ["terminal clearance or board edge"]
                continue
            path = next((p for p in bridges(start,goal,plane) if clear(p)), None)
            if not path and remaining[net]:
                event = dict(strategy="astar", layer=layer, clearance_mil=10)
                attempts.append(event)
                path = detour(start, goal, obstacles, boundary, radius, event, min(remaining[net],TRACE_EDGE),plane)
                remaining[net] -= event["expanded"]
            if not path:
                event["blocked"] = ["no path within search budget"]
                continue
            path_mil = [[round(c/0.0254,6) for c in pt] for pt in path]
            if accept(net, [dict(net=net, layer=layer, width=width, points=path_mil)], []):
                event.update(accepted=True, path_mm=path)
                done = True
                break
        if not done and allow_vias and (a,1) not in blocked and (b,1) not in blocked:
            if previous and (distance,net,a,b) in early:
                cross(net,a,b)
            else:
                rejected.append((net,a,b))
    for net,a,b in rejected:
        if not connected(net,a,b):
            cross(net,a,b)
    report = check(board, objects)
    report["prioritized"] = sorted(urgent)
    report["terminalConflicts"] = conflicts
    report["clearance_mil"] = 10
    report["unresolved"] = sorted(report["opens"])
    if report["shorts"]:
        return fail("short after routing")
    if plane:
        return dict(**fail("GND plane pending native pour and readback"),previewTracks=tracks,previewVias=vias)
    if report["opens"]:
        return fail("unrouted within budget: " + ", ".join(report["opens"]))
    return dict(complete=True, tracks=tracks, vias=vias, history=history, report=report)


def route_all(board, allow_vias=True, max_passes=3):
    """Reroute from the same blank board, never combine partial passes."""
    if max_passes not in (1,2,3):
        raise ValueError("max_passes must be 1, 2 or 3")
    started = time.perf_counter()
    plane = board.get("ground_plane")=="GND"
    fingerprint = hashlib.sha256(json.dumps(
        {k:board.get(k,[]) for k in ("bounds_mm","keepouts_mm","pads","lines","vias")+(("ground_plane",) if plane else ())},
        sort_keys=True,separators=(",",":")).encode()).hexdigest()
    selected, best, rescue = None, None, set()
    passes = []
    modes = ("signal-first","island-first","combined-islands") if plane else ("signal-first","isolated-first","ground-last")
    for mode in modes[:max_passes]:
        if mode == "isolated-first" and not rescue:
            continue
        if mode == "ground-last" and not any(p["net"]=="3V3" for p in board["pads"]):
            continue
        t = time.perf_counter()
        previous = [(net,g) for p in passes for net,g in p["opens"].items()] if plane else None
        run = _route_once(board, allow_vias, rescue, mode=="ground-last", previous)
        report = run["report"]
        opens = report["opens"]
        if plane:
            opens = {k:v for k,v in opens.items() if k!="GND"}
            report.update(signalOpens=opens,groundPending=True)
            run.setdefault("previewTracks",[])
            run.setdefault("previewVias",[])
        history = run["history"]
        trace_expanded = sum(attempt.get("expanded",0) for event in history for attempt in event.get("attempts",[]))
        via_expanded = sum(event.get("expanded",0) for event in history)
        missing = sum(len(groups)-1 for groups in opens.values())
        via_count = sum(len(event.get("vias",[])) for event in history)
        passes.append(dict(strategy=mode,complete=run["complete"],reason=run.get("reason"),
                           elapsedMs=round(1000*(time.perf_counter()-t)),prioritized=report.get("prioritized",[]),
                           expandedTrace=trace_expanded,expandedUnderpass=via_expanded,attempts=len(history),
                           trialTracks=report["tracks"],trialVias=via_count,opens=opens,
                           shorts=report["shorts"],missingLinks=missing))
        # A complete board always wins. On failure expose the most informative
        # whole attempt; never score connectivity by the number of segments.
        score = (not run["complete"],len(report["shorts"]),len(opens),missing,via_count)
        if best is None or score < best:
            best, selected, winner = score, run, mode
        if run["complete"] or report["shorts"] or not history or not opens:
            break
        if mode == "signal-first":
            # Only move terminals with a valid exit to the front. Impossible
            # centre escapes remain in every attempt and in the final audit.
            excluded = {item["pad"] for item in report["terminalConflicts"]
                        if item["layer"]==1 and "offset_mm" not in item}
            rescue = {group[0] for groups in opens.values() for group in groups
                      if len(group)==1 and group[0] not in excluded}

    selected["search"] = dict(inputHash=fingerprint,selected=winner,passes=passes,allowVias=allow_vias,
                              elapsedMs=round(1000*(time.perf_counter()-started)),
                              budget=dict(maxPasses=max_passes,tracePerNet=TRACE_LIMIT,
                                          underpassPerNet=UNDERPASS_LIMIT if allow_vias else 0,
                                          tracePerEdge=TRACE_EDGE,underpassPerEdge=UNDERPASS_EDGE if allow_vias else 0))
    return selected


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf8") as source:
        board = json.load(source)
    print(json.dumps(route_all(board, "--top-only" not in sys.argv) if "--route" in sys.argv else repair(board) if "--repair" in sys.argv else check(board)))
