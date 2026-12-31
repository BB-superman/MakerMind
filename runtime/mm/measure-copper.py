"""H4 read-only millimetre geometry. pours are actual filled polygon pieces, not pour commands."""
import json
import runpy
import sys
from pathlib import Path
from shapely import Polygon, Point, LineString, box, union_all, get_parts, STRtree
from shapely.affinity import rotate

islands = runpy.run_path(str(Path(__file__).with_name("copper-check.py")))["islands"]
inspect_corridors = runpy.run_path(str(Path(__file__).with_name("return-corridor.py")))["inspect"]


def drill_shape(item):
    x,y,w=item["x"],item["y"],item["drill"]
    h=item.get("drillHeight",item.get("drill_h",w))
    if min(w,h)<=0 or item.get("drill_h",h)!=h:
        raise ValueError("invalid slot")
    if w==h:
        return Point(x,y).buffer(w/2,quad_segs=64)
    dx,dy=max(w-h,0)/2,max(h-w,0)/2
    tool=LineString([(x-dx,y-dy),(x+dx,y+dy)]).buffer(min(w,h)/2,quad_segs=64)
    return rotate(tool,item.get("angle",0),origin=(x,y))


def conductors(board, rules, stage, issue):
    post = stage in ("postPour", "final")
    planes = rules["planes"]
    objects, holes = [], []
    outline = box(0, 0, board["width"], board["height"])
    layers = list(range(1, rules["layers"] + 1))

    def add(item, kind, geom, key):
        if geom.is_empty or not geom.is_valid or geom.area <= 0:
            raise ValueError("invalid copper "+key)
        if not outline.covers(geom):
            issue("outside", item["net"], key, "inside", "铜形超出板框", "核对外形和坐标")
        if kind=="pour":
            gap=geom.distance(outline.boundary)
            if gap+1e-9<rules.get("minEdge",0):
                issue("pourEdge",item["net"],gap,rules["minEdge"],"实铜与板边距离不足","增加局部退让")
            if item["net"] not in planes or item["layer"] not in planes[item["net"]]["layers"]:
                issue("unexpectedPlane",item["net"],item["layer"],list(planes),"铜区未获指定","核对铜区所属网络和层")
            for zone in rules.get("copperKeepouts",[]):
                if item["layer"] in zone["layers"] and geom.intersects(Polygon(zone["outer"])):
                    issue("keepout",item["net"],key,zone["outer"],"禁铜区侵入","裁剪后重新检查")
        span = [item["layer"]] if "layer" in item else layers
        if kind == "via" or item.get("drill"):
            drill = item["drill"]
            if drill <= 0:
                raise ValueError("invalid drill")
            hole = drill_shape(item)
            if not geom.contains_properly(hole):
                raise ValueError("missing annular support")
            if item.get("plated") is False:
                raise ValueError("non-plated hole cannot join layers")
            span = item.get("layers", layers)
            holes.append((span, hole))
        if not span or not set(span).issubset(layers):
            raise ValueError("unknown layer")
        objects.append(dict(id=key, ref=item.get("ref"), net=item["net"], kind=kind, shape=geom, layers=span))

    for p in board["pads"]:
        x,y,w,h = p["x"],p["y"],p["width"]/2,p["height"]/2
        if min(w,h)<=0 or "layer" not in p:
            raise ValueError("invalid pad")
        if p.get("shape","rect") == "rect":
            shape = rotate(box(x-w,y-h,x+w,y+h), p.get("angle",0), origin=(x,y))
        elif p["shape"] == "circle" and w == h:
            shape = Point(x,y).buffer(w,quad_segs=64)
        else:
            raise ValueError("unsupported pad shape")
        add(p,"pad",shape,p.get("id") or f"{p['ref']}.{p['pin']}")
    for i,t in enumerate(board["tracks"]):
        line=LineString([(t["x1"],t["y1"]),(t["x2"],t["y2"])])
        if not line.length:
            issue("zeroLength",t["net"],0,">0","零长度走线","核对分支后删除")
        t["layer"]
        add(t,"track",line.buffer(t["width"]/2,quad_segs=32),f"track-{i}")
    for i,v in enumerate(board["vias"]):
        add(v,"via",Point(v["x"],v["y"]).buffer(v["diameter"]/2,quad_segs=64),f"via-{i}")
    if post:
        for i,p in enumerate(board["pours"]):
            if p.get("filled") is not True or "layer" not in p:
                raise ValueError("filled polygon required")
            add(p,"pour",Polygon(p["outer"],p.get("holes",[])),f"pour-{i}")
    for h in board.get("holes", []):
        if h["drill"] <= 0 or h.get("plated"):
            raise ValueError("expected non-plated mechanical through hole")
        holes.append((layers, drill_shape(h)))
    # Drill voids apply to all conductors on each affected layer. Preserve separated pieces.
    cuts={layer:union_all([h for span,h in holes if layer in span]) for layer in layers}
    copper=[]
    for o in objects:
        if len(o["layers"])>1 and any(not cuts[o["layers"][0]].equals(cuts[l]) for l in o["layers"]):
            raise ValueError("layer-specific blind hole intersections require stack model")
        g=o["shape"].difference(cuts[o["layers"][0]])
        if g.is_empty or (len(o["layers"])>1 and g.geom_type!="Polygon"):
            raise ValueError("drill removed conductor or split annulus")
        for part in get_parts(g):
            copper.append(dict(o,shape=part))
    return objects, holes, copper


def measure(board, rules, stage):
    post = stage in ("postPour", "final")
    planes = rules["planes"]
    issues, coverage, necks, reference = [], [], [], []
    outline = box(0, 0, board["width"], board["height"])
    layers = list(range(1, rules["layers"] + 1))

    def issue(code, net, actual, required, reason, repair, obj=None, severity="hard"):
        obj = obj or {}
        issues.append(dict(code=code, source="MM-K-c34f8ccfc129" if net in planes else "MM-R-77c307c214c7ec30",
                           severity=severity, net=net, ref=obj.get("id"), layer=obj.get("layers"),
                           at=list(obj["shape"].representative_point().coords[0]) if "shape" in obj else None,
                           actual=actual, required=required, reason=reason, repair=repair))

    _, _, copper = conductors(board, rules, stage, issue)
    tree=STRtree([c["shape"] for c in copper])
    for i,a in enumerate(copper):
        for j in tree.query(a["shape"].buffer(rules["minClearance"]+1e-9)):
            b=copper[j]
            if j<=i or a["net"]==b["net"] or not set(a["layers"]).intersection(b["layers"]):
                continue
            distance=a["shape"].distance(b["shape"])
            if (distance>1e-9 and a["kind"]==b["kind"]=="pad" and a["ref"]==b["ref"]
                    and a["id"]!=b["id"] and any(
                        p.get("source") and p["gapMil"]>0 and p["ref"]==a["ref"]
                        and set(p["ids"])=={a["id"],b["id"]} for p in rules.get("libraryPadPairs",[]))):
                continue
            if distance==0 or distance+1e-9<rules["minClearance"]:
                issue("short" if distance==0 else "clearance",a["net"],distance,rules["minClearance"],
                      "异网铜形接触或净距不足 "+b["id"],"调整铜形或路径",a)
    if post:
        for source,(net,target) in rules.get("referenceLayers",{}).items():
            if int(source) not in layers or target==int(source) or target not in planes.get(net,{}).get("layers",[]):
                issue("referenceUnknown",net,target,"declared reference layer","缺少有效的参考铜层映射","按实际叠层复核",severity="unknown")
    groups, anchored = {}, set()
    for net in sorted({c["net"] for c in copper if c["net"]} | set(planes)):
        components=islands(copper,net)
        if net not in {p["net"] for p in board["pads"]}:
            issue("extraNet",net,net,"declared net","存在无焊盘铜网","核对原始网络")
        pads=[[o["id"] for o in group if o["kind"]=="pad"] for group in components]
        groups[net]=pads
        if stage!="placement" and (post or net not in planes) and sum(bool(g) for g in pads)>1:
            issue("open",net,pads,1,"同网焊盘不在同一铜形分量","重选通道或检查地铜",components[-1][0])
        if not post or net not in planes:
            continue
        plane=planes[net]
        if not plane["layers"] or not set(plane["layers"]).issubset(layers):
            raise ValueError("missing or invalid plane layers")
        if sum(g.count(plane["anchor"]) for g in pads)!=1:
            issue("anchor",net,plane["anchor"],"pad","入口地脚缺失","复核供电入口")
        for group,ids in zip(components,pads):
            if plane["anchor"] in ids:
                anchored.update(o["id"] for o in group if o["kind"]=="via")
            if plane["anchor"] not in ids:
                issue("island",net,ids,plane["anchor"],"铜岛无法到达入口","复核退让和跨层接触",group[0])
        for layer in plane["layers"]:
            fill=union_all([o["shape"] for o in copper if o["kind"]=="pour" and o["net"]==net and layer in o["layers"]])
            coverage.append(dict(net=net,layer=layer,area=fill.area,ratio=fill.area/outline.area))
            if fill.is_empty:
                issue("missingFill",net,0,1,"缺少指定层实铜","重建并回读铜形",severity="unknown")
                continue
            width=plane["minNeck"]
            if width<=0:
                raise ValueError("invalid neck threshold")
            for area in get_parts(fill):
                core=area.buffer(-width/2+1e-9)
                if core.is_empty or len(core.geoms if hasattr(core,"geoms") else [core])>1:
                    necks.append([net,layer,list(area.bounds)])
                    issue("neck",net,list(area.bounds),width,"收缩后铜核分离或消失","复核狭颈及热焊盘辐条",severity="unknown")
            for t in board["tracks"]:
                if rules.get("referenceLayers",{}).get(str(t["layer"]))!=[net,layer]:
                    continue
                line=LineString([(t["x1"],t["y1"]),(t["x2"],t["y2"])])
                missing=line.difference(fill).length
                loss=line.buffer(t["width"]/2).difference(fill).area
                reference.append(dict(net=t["net"],layer=layer,missingLength=missing,missingArea=loss))
                if loss>1e-9:
                    issue("referenceGap",t["net"],loss,0,"参考面覆盖不完整","调整信号路径或恢复参考铜",severity="unknown")
    corridors = list(inspect_corridors(board,rules,copper,anchored)) if post and planes else []
    for row in corridors:
        if row["review"]:
            issue("returnCorridor",row["net"],row["review"],"continuous local reference",
                  "换层入口与回流孔缺少局部铜面通道证据","复核参考层、重布入口或调整回流孔",
                  dict(id=row["via"],shape=Point(row["at"])),severity="unknown")
    return dict(groups=groups,coverage=coverage,necks=necks,reference=reference,corridors=corridors,issues=issues)


if __name__=="__main__":
    print(json.dumps(measure(**json.load(sys.stdin)),allow_nan=False))
