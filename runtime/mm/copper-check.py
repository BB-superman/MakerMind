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


def check(board):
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


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf8") as source:
        print(json.dumps(check(json.load(source))))
