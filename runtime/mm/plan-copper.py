"""H6 offline two-layer polygon planner, mm. stdin {board,rules}; no native writes.

H4 boards before pour only. Optional board.holes: [{x,y,drill}] mechanical
through holes. One plane per layer. Optional plane.thermal:
{pads:["U1.1"],width,gap,minSpokes:2} selects four orthogonal relief spokes.
maxStitchVias limits added barrels; maxStitchDistance is centre-to-centre.
This is a geometric planning proposal, not plating, impedance or DRC evidence.
"""
from copy import deepcopy
import json
import math
from pathlib import Path
import runpy
import sys

from shapely import Point, Polygon, box, union_all, get_parts
from shapely.errors import GEOSException
from shapely.ops import nearest_points

shared = runpy.run_path(str(Path(__file__).with_name("measure-copper.py")))
conductors, measure, islands = (shared[k] for k in ("conductors", "measure", "islands"))
EPS = 1e-8


def expand(shape, distance):
    # Circumscribe round offsets rather than cutting clearance at chord midpoints.
    return shape.buffer((distance + 1e-5)/math.cos(math.pi/128), quad_segs=32)


def pieces(geom):
    return [p for p in get_parts(geom) if p.geom_type == "Polygon" and p.area > EPS]


def serialize(net, layer, geom):
    for piece in pieces(geom):
        yield dict(net=net, layer=layer, filled=True, outer=list(piece.exterior.coords),
                   holes=[list(r.coords) for r in piece.interiors])


def relief(pad, settings):
    width, gap = settings["width"], settings["gap"]
    if min(width, gap) <= 0 or settings.get("minSpokes", 2) not in range(1, 5):
        raise ValueError("invalid thermal rules")
    x, y = pad.centroid.coords[0]
    x0, y0, x1, y1 = pad.bounds
    if width >= min(x1-x0, y1-y0):
        raise ValueError("thermal spoke not narrower than pad")
    ring = expand(pad, gap).difference(pad)
    r = width/2
    arms = [box(x, y-r, x1+gap+width, y+r), box(x0-gap-width, y-r, x, y+r),
            box(x-r, y, x+r, y1+gap+width), box(x-r, y0-gap-width, x+r, y)]
    # Include a shoulder beyond the moat. A spoke finishing at the outer
    # edge of the slot, with no plane to land on, must not count as contact.
    shoulder = expand(pad, gap+width/2).difference(pad)
    return ring.difference(union_all(arms)), [arm.intersection(shoulder) for arm in arms]


def check_contacts(readback, planes, stats, report, before_fill=False):
    for obj in readback:
        if obj["kind"] != "via" and not (obj["kind"]=="pad" and len(obj["layers"])>1):
            continue
        net = obj["net"]
        if before_fill and obj["net"] in planes:
            continue
        required = planes.get(net, {}).get("layers", obj["layers"])
        contact = []
        for side in required:
            matches = [o for o in readback if o is not obj and o["net"]==net and side in o["layers"]
                       and o["shape"].intersection(obj["shape"]).area>EPS]
            if matches:
                contact.append(side)
        stats["contacts"].append(dict(id=obj["id"], net=net, layers=contact))
        if set(contact)!=set(required):
            report("barrelContact", net, contact, required, "镀孔缺少同网铜接触", obj)


def plan(board, rules):
    result = dict(board=deepcopy(board), issues=[], measurements=dict(
        stitches=[], thermal=[], contacts=[], transitions=[], removedIslands=[],
        productionEligible=False))
    candidate, stats = result["board"], result["measurements"]
    planes = rules["planes"]
    clearance, edge = rules["minClearance"], rules["minEdge"]
    hole_gap = rules.get("minHoleClearance", clearance)
    if rules["layers"] != 2 or not planes or board.get("outline") or board.get("cutouts"):
        raise ValueError("expected rectangular dual layer board and declared planes")
    if board.get("pours") or board.get("zones"):
        raise ValueError("refusing to replace existing copper regions")
    if min(clearance, edge, hole_gap) < 0 or min(board["width"], board["height"]) <= 2*edge:
        raise ValueError("invalid copper margins")
    layers = {}
    for net, plane in planes.items():
        if not plane.get("layers") or not plane.get("anchor") or plane["minNeck"] <= 0:
            raise ValueError("incomplete plane rules")
        for layer in plane["layers"]:
            if layer not in (1, 2) or layer in layers:
                raise ValueError("ambiguous plane ownership; explicit partition required")
            layers[layer] = net

    def report(code, net, actual, required, reason, obj=None, severity="hard"):
        obj = obj or {}
        result["issues"].append(dict(code=code, severity=severity, source="plan-copper",
            net=net, ref=obj.get("id"), layer=obj.get("layer"), actual=actual, required=required,
            at=[obj["x"], obj["y"]] if "x" in obj else None, reason=reason,
            repair="复核实际铜形和工艺约束后重新规划"))

    # Verify actual pad connectivity after track cleanup, even for direct
    # planner callers. A successful path search alone is insufficient.
    pre = measure(candidate, rules, "prePour")
    if any(i["code"] == "open" for i in pre["issues"]):
        result["issues"] = pre["issues"]
        _, _, bare = conductors(candidate, rules, "prePour", lambda *a, **k: None)
        check_contacts(bare, planes, stats, report, before_fill=True)
        result["deferredPlanes"] = list(planes)
        return result
    raw, holes, _ = conductors(candidate, rules, "prePour", report)
    outline = box(edge, edge, board["width"]-edge, board["height"]-edge)
    keepouts = [(k["layers"], Polygon(k["outer"])) for k in rules.get("copperKeepouts", [])]
    if any(not geom.is_valid or not span or not set(span) <= {1, 2} for span, geom in keepouts):
        raise ValueError("invalid copper keepout")
    for obj in raw:
        for span, zone in keepouts:
            if set(span).intersection(obj["layers"]) and zone.intersects(obj["shape"]):
                report("keepout", obj["net"], obj["id"], span, "已有铜形侵入禁区", obj)
    for item in board["vias"] + board["pads"]:
        if not item.get("drill"):
            continue
        if set(item.get("layers", [1,2])) != {1,2}:
            raise ValueError("through barrels only")
        w=item["drill"]
        h=item.get("drillHeight",item.get("drill_h",w))
        drill=min(w,h)
        if "diameter" in item or item.get("shape")=="circle":
            ring=(item.get("diameter",item.get("width"))-max(w,h))/2
        else:
            ring=min(item["width"]-w,item["height"]-h)/2
        if w!=h and (not rules.get("minSlotWidth") or drill<rules["minSlotWidth"]-EPS):
            report("slotWidth",item["net"],drill,rules.get("minSlotWidth"),"槽孔短轴或刀具限制未通过",item)
        if ring < rules.get("minAnnular", 0)-EPS:
            report("annular",item["net"],ring,rules["minAnnular"],"镀孔环宽不足",item)
        if drill < rules.get("minDrill", 0)-EPS:
            report("drill",item["net"],drill,rules["minDrill"],"孔径低于工艺下限",item)
    for h in board.get("holes", []):
        tool = shared["drill_shape"](h)
        height=h.get("drillHeight",h.get("drill_h",h["drill"]))
        if height!=h["drill"] and (not rules.get("minSlotWidth") or min(h["drill"],height)<rules["minSlotWidth"]-EPS):
            report("slotWidth",None,min(h["drill"],height),rules.get("minSlotWidth"),"机械槽孔缺少有效刀具依据",h)
        for obj in raw:
            distance = tool.distance(obj["shape"])
            if distance < hole_gap-EPS:
                report("holeCopper",obj["net"],distance,hole_gap,"机械孔与已有铜形间距不足",h)
    for i, (_, h) in enumerate(holes):
        for _, other in holes[:i]:
            if h.distance(other) < hole_gap-EPS or h.intersects(other):
                report("drillGap", None, h.distance(other), hole_gap, "钻孔相交或间隔不足")
    fills, spokes = {}, []
    for layer, net in layers.items():
        plane = planes[net]
        exclusions = [expand(z, clearance) for span, z in keepouts if layer in span]
        for obj in raw:
            if layer in obj["layers"] and obj["net"] != net:
                exclusions.append(expand(obj["shape"], clearance + max(0,rules.get("pourMarginMm",0))))
        for h in board.get("holes", []):
            exclusions.append(expand(shared["drill_shape"](h),hole_gap))
        for h in board["vias"]+board["pads"]:
            if h.get("drill") and h["net"] != net:
                exclusions.append(expand(shared["drill_shape"](h),hole_gap))
        thermal = plane.get("thermal")
        if thermal:
            for key in thermal["pads"]:
                pads = [o for o in raw if o["id"] == key and o["kind"] == "pad" and o["net"] == net]
                if len(pads) != 1:
                    raise ValueError("missing or ambiguous relief pad "+key)
                if layer not in pads[0]["layers"]:
                    continue
                void, arms = relief(pads[0]["shape"], thermal)
                exclusions.append(void)
                spokes.append((net, layer, key, arms, thermal))
        fills[layer] = outline.difference(union_all(exclusions))
    candidate["pours"] = [p for layer, fill in fills.items() for p in serialize(layers[layer], layer, fill)]
    # Group the real copper with drill voids, then discard only detached, empty
    # regions that cannot serve an existing terminal after the stitch pass.
    _, _, copper = conductors(candidate, rules, "postPour", lambda *a, **k: None)
    via_drill = rules.get("viaDrill", max(.3, rules.get("minDrill", 0)))
    via_dia = rules.get("viaDiameter", via_drill+2*max(.15, rules.get("minAnnular", 0)))
    limit = rules.get("maxStitchVias", 16)
    radius = via_dia/2
    spacing = rules.get("maxStitchDistance")
    if via_drill <= 0 or via_drill < rules.get("minDrill", 0)-EPS or via_dia <= via_drill or (
        radius-via_drill/2 < rules.get("minAnnular", 0)-EPS or not isinstance(limit, int) or limit < 0):
        raise ValueError("invalid stitching via dimensions or budget")
    if spacing is not None and spacing <= 0:
        raise ValueError("invalid stitching distance")
    # Do not drill in a pad or route. Exclude the full via footprint on both
    # layers, even if a thermal or keepout exists on only one face.
    forbidden = union_all([expand(o["shape"], radius+clearance) for o in raw] +
                          [expand(h, via_drill/2+hole_gap) for _, h in holes])
    base_vias = list(board["vias"])
    for net, plane in planes.items():
        if set(plane["layers"]) != {1, 2}:
            continue
        groups = islands(copper, net)
        roots = [i for i, group in enumerate(groups) if any(
            o["kind"] == "pad" and o["id"] == plane["anchor"] for o in group)]
        if len(roots) != 1:
            continue
        root = roots[0]
        free = fills[1].intersection(fills[2]).buffer(-radius-EPS).difference(forbidden)
        for layer in (1, 2):
            free = free.difference(union_all([expand(arm, radius)
                for _, side, _, arms, _ in spokes if side == layer for arm in arms]))
        regions = {i:union_all([o["shape"] for o in group if o["kind"] == "pour"])
                   for i, group in enumerate(groups)}
        transitions = [v for v in base_vias if v["net"] not in planes]

        def stitch(target, purpose):
            nonlocal free
            if target.is_empty or len(stats["stitches"]) >= limit:
                return False
            # Prefer a location near a signal transition when it can also
            # connect a new island. Otherwise use an interior point.
            site = target.representative_point()
            if rules.get("stitchMode") == "interior":
                interior = target.buffer(-via_dia/4)
                if not interior.is_empty:
                    site = interior.representative_point()
            if spacing:
                for via in transitions:
                    near = target.intersection(Point(via["x"], via["y"]).buffer(spacing))
                    if near.area > EPS:
                        site = near.representative_point()
                        break
            via = dict(net=net, x=site.x, y=site.y, diameter=via_dia, drill=via_drill, plated=True)
            candidate["vias"].append(via)
            stats["stitches"].append(dict(via, purpose=purpose))
            free = free.difference(expand(site, max(via_dia+clearance, via_drill+hole_gap)))
            return True

        while not free.is_empty and len(stats["stitches"]) < limit:
            options = []
            for i, region in regions.items():
                if i == root:
                    continue
                target = free.intersection(regions[root]).intersection(region)
                if target.area > EPS:
                    options.append((sum(o["kind"]=="pad" for o in groups[i]),target.area,i,target))
            if not options:
                break
            _, _, i, target = max(options)
            if not stitch(target, "anchor"):
                break
            regions[root] = regions[root].union(regions.pop(i))
        if spacing:
            for via in transitions:
                center = Point(via["x"], via["y"])
                if not any(v["net"] == net and center.distance(Point(v["x"], v["y"])) <= spacing
                           for v in candidate["vias"]):
                    target = free.intersection(regions[root]).intersection(center.buffer(spacing))
                    if target.area > EPS:
                        stitch(target, "reference")
    # Re-evaluate connectivity with all selected barrels present. Erase bare
    # islands, retaining pads and existing traces even if unreachable.
    _, _, checked = conductors(candidate, rules, "postPour", lambda *a, **k: None)
    retained = {layer:[] for layer in layers}
    for net, plane in planes.items():
        for group in islands(checked, net):
            bare = all(o["kind"]=="pour" for o in group)
            for obj in group:
                if obj["kind"] != "pour":
                    continue
                layer = obj["layers"][0]
                if bare:
                    stats["removedIslands"].append(dict(layer=layer, net=net, area=obj["shape"].area))
                else:
                    retained[layer].append(obj["shape"])
    final = {layer:union_all(parts) for layer, parts in retained.items()}
    candidate["pours"] = [p for layer, fill in final.items() for p in serialize(layers[layer], layer, fill)]
    for net, layer, key, arms, settings in spokes:
        count = sum(a.area > EPS and a.difference(final[layer]).area < EPS for a in arms)
        minimum = settings.get("minSpokes", 2)
        stats["thermal"].append(dict(net=net, layer=layer, pad=key, count=count, width=settings["width"]))
        if count < minimum or settings["width"] < planes[net]["minNeck"]-EPS:
            report("thermalSpokes", net, [count,settings["width"]], [minimum,planes[net]["minNeck"]],
                   "热隔离辐条数量或宽度不足", dict(id=key,layer=layer))
    # Independent re-read of the serialized proposal, including annulus voids.
    verification = measure(candidate, rules, "postPour")
    result["issues"].extend(verification.pop("issues"))
    stats.update(verification)
    _, _, readback = conductors(candidate, rules, "postPour", lambda *a, **k: None)
    anchored = set()
    for net, plane in planes.items():
        for group in islands(readback, net):
            if any(o["kind"]=="pad" and o["id"]==plane["anchor"] for o in group):
                anchored.update(o["id"] for o in group if o["kind"]=="via")
    check_contacts(readback, planes, stats, report)
    for v in base_vias:
        if v["net"] in planes:
            continue
        refs = rules.get("referenceLayers", {})
        mapped = [refs.get(str(l)) for l in (1,2)]
        if not all(mapped) or mapped[0][0]!=mapped[1][0] or spacing is None:
            report("transitionUnknown", v["net"], mapped, "reference layers and stitch distance",
                   "换层参考或地孔距离约束缺失", v, "unknown")
            continue
        net = mapped[0][0]
        distances = [math.hypot(a["x"]-v["x"],a["y"]-v["y"]) for i,a in enumerate(candidate["vias"])
                     if a["net"]==net and f"via-{i}" in anchored]
        near = min(distances, default=None)
        stats["transitions"].append(dict(x=v["x"],y=v["y"],net=v["net"],reference=net,distance=near))
        if near is None or near>spacing+EPS:
            report("transitionReturn",v["net"],near,spacing,"换层附近缺少连至入口的回流孔",v)
    return result


def plan_copper(board, rules):
    try:
        return plan(board, rules)
    except (ValueError, KeyError, TypeError, GEOSException, AttributeError, IndexError) as exc:
        return dict(board=board, measurements=dict(productionEligible=False), issues=[dict(
            code="copperInput",severity="unknown",source="plan-copper",actual=str(exc),
            required="valid two-layer geometry",reason="无法构造确定的铜形",repair="核对板框、网络与孔参数")])


if __name__=="__main__":
    print(json.dumps(plan_copper(**json.load(sys.stdin)),allow_nan=False))

