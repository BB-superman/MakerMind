"""Adapted from sjxbbdb/easyeda-pcb-design scripts/return_corridor.py:65-139
1f47118541d3808e44e05e1397f766bc5932139a
MIT License

Copyright (c) 2026 sjxbbdb

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

"""
from shapely import Point, LineString, get_parts, union_all


def window(plane, disk, probe, width):
    if not plane.covers(probe):
        return None, "probe_outside_reference"
    inset = plane.intersection(disk).buffer(-width/2, quad_segs=32)
    matches = [g for g in get_parts(inset) if g.contains(probe)]
    if len(matches) != 1:
        return None, "probe_without_margin"
    return matches[0], None


def inspect(board, rules, copper, anchored):
    refs = rules.get("referenceLayers", {})
    radius = rules.get("maxStitchDistance")
    planes = rules["planes"]
    fills = {}
    for i, via in enumerate(board["vias"]):
        if via["net"] in planes:
            continue
        origin = Point(via["x"], via["y"])
        result = dict(via=f"via-{i}", net=via["net"], at=list(origin.coords[0]),
                      entries=[], common=[], review=[])
        entries = {}
        for t in board["tracks"]:
            if t["net"] != via["net"]:
                continue
            a, b = (t["x1"], t["y1"]), (t["x2"], t["y2"])
            if origin.distance(Point(b)) < origin.distance(Point(a)):
                a, b = b, a
            if origin.distance(Point(a)) <= 1e-7:
                entries.setdefault(t["layer"], []).append((LineString([a,b]), t["width"]))
        if len(entries)<2 or not radius or radius<=0 or any(str(l) not in refs for l in entries):
            result["review"].append("missing_stack_or_entry_or_radius")
            yield result
            continue
        targets = {tuple(refs[str(layer)]) for layer in entries}
        if len({net for net,_ in targets})!=1:
            result["review"].append("reference_net_change_check_ac_return")
            yield result
            continue
        disk = origin.buffer(radius, quad_segs=128)
        common = None
        for layer, branches in entries.items():
            net, target = refs[str(layer)]
            plane = planes.get(net,{})
            if target not in plane.get("layers",[]) or target==layer:
                result["review"].append("invalid_reference")
                continue
            if (net,target) not in fills:
                fills[net,target] = union_all([o["shape"] for o in copper if o["kind"]=="pour"
                    and o["net"]==net and target in o["layers"]])
            fill = fills[net,target]
            width = plane["minNeck"]
            for line, trace in branches:
                row = dict(layer=layer, target=target, reference=net, candidates=[])
                result["entries"].append(row)
                distance = via["diameter"]/2+rules["minClearance"]+max(0,rules.get("pourMarginMm",0))+max(width,trace)/2+0.001
                if min(radius,line.length)<=distance:
                    result["review"].append("entry_too_short")
                    continue
                probe = line.interpolate(distance)
                row["probe"] = list(probe.coords[0])
                strip = LineString([probe,line.interpolate(radius)]).buffer(trace/2,cap_style=2)
                row["uncoveredMm2"] = strip.difference(fill).area
                if row["uncoveredMm2"]>1e-8:
                    result["review"].append("interrupted_entry_strip")
                area, reason = window(fill,disk,probe,width)
                if reason:
                    result["review"].append(reason)
                    continue
                eligible = set()
                for j, ground in enumerate(board["vias"]):
                    key = f"via-{j}"
                    if ground["net"]!=net or key not in anchored or ground.get("plated") is False:
                        continue
                    if target not in ground.get("layers",range(1,rules["layers"]+1)):
                        continue
                    center = Point(ground["x"],ground["y"])
                    if center.distance(origin)>radius:
                        continue
                    # The drill void is absent from actual fill. Test the outer
                    # circumference, never the drilled-out centre.
                    ring = center.buffer(ground["diameter"]/2,quad_segs=64).boundary
                    local = disk.covers(ring) and fill.covers(ring) and area.intersection(ring).length > 1e-8
                    row["candidates"].append(dict(id=key,local=local))
                    if local:
                        eligible.add(key)
                common = eligible if common is None else common & eligible
        result["common"] = sorted(common or [])
        if not result["common"]:
            result["review"].append("no_common_local_return")
        yield result
