"""Extract fixed pad demand without consulting routed copper or zone fills."""
import sys, math, re, json, hashlib
from collections import defaultdict, Counter
from concurrent.futures import ProcessPoolExecutor
from kicad_dev import CACHE, boards, source

sys.path.insert(0,str(CACHE/"lib"))
import sexpdata

TOKEN = re.compile(rb'"(?:[^"\\]++|\\.)*+"|[()]')
KEEP = re.compile(rb'\(\s*(?:version|module|footprint|layers|net)\s')


def forms(data):
    depth = 0
    for token in TOKEN.finditer(data):
        if token[0] == b"(":
            depth += 1
            if depth == 2:
                start = token.start()
        elif token[0] == b")":
            if depth == 2 and KEEP.match(data,start):
                yield sexpdata.loads(data[start:token.end()].decode(),nil=None,true=None)
            depth -= 1
    if depth:
        raise ValueError("Unbalanced input")


def children(form,*names):
    return (x for x in form if isinstance(x,list) and x and str(x[0]) in names)


def extract(data):
    pads, names, stack = [], {}, []
    for obj in forms(data):
        tag = str(obj[0])
        if tag == "layers":
            stack = [str(layer[1]) for layer in obj[1:] if str(layer[2]) in ("signal","power","mixed","jumper")]
        elif tag == "net":
            names[obj[1]] = str(obj[2])
        elif tag in ("module","footprint"):
            at = next(children(obj,"at"))
            angle = math.radians(at[3] if len(at)>3 and isinstance(at[3],(float,int)) else 0)
            c,s = math.cos(angle),math.sin(angle)
            for pad in children(obj,"pad"):
                pos = next(children(pad,"at"))
                x,y = pos[1:3]
                net = next(children(pad,"net"),[None,0])
                layers = next(children(pad,"layers"))
                pads.append([net[-1],round(at[1]+x*c+y*s,6),round(at[2]-x*s+y*c,6),
                             list(map(str,layers[1:])),str(pad[2]),str(pad[3])])
    for p in pads:
        if isinstance(p[0],int):
            p[0] = names[p[0]] if p[0] else ""
        else:
            p[0] = str(p[0])
    return stack,pads


def tree(points):
    # Prim on the complete Euclidean graph. Preserve coincident terminals.
    first,*rest = points
    costs = [math.dist(first,p) for p in rest]
    length = 0
    while rest:
        i = costs.index(min(costs))
        length += costs.pop(i)
        origin = rest.pop(i)
        costs = [min(d,math.dist(origin,p)) for d,p in zip(costs,rest)]
    return length


def measure(m):
    row = {k:m[k] for k in ("repo","sha256","family","layers","pads","tier")}
    try:
        stack,pads = extract(source(m))
        if len(pads)!=m["pads"] or not stack:
            raise ValueError(f"inventory {len(pads)}, {len(stack)}")
        nets = defaultdict(list)
        for name,x,y,*_ in pads:
            if name:
                nets[name].append((x,y))
        groups = [ps for ps in nets.values() if len(ps)>1]
        if not groups:
            raise ValueError("No multi-pad networks")
        payload = json.dumps([stack,pads],separators=(",",":")).encode()
        row.update(stack=stack,inputHash=hashlib.sha256(payload).hexdigest(),
                   padTypes=dict(Counter(p[4] for p in pads)),multiPin=len(groups),
                   single=len(nets)-len(groups),requestedPads=sum(map(len,groups)),
                   edges=sum(len(ps)-1 for ps in groups),maxFanout=max(map(len,groups)),
                   mstMm=round(sum(tree(ps) for ps in groups),3))
        row["capacityExceeded"] = [key for key,limit in (("multiPin",128),("edges",512),("maxFanout",128))
                                   if row[key] > limit]
        (CACHE/(m["blob"]+".pads.json")).write_bytes(payload)
    except Exception as e:
        row["blocked"] = repr(e)[:200]
    return row


if __name__ == "__main__":
    with ProcessPoolExecutor(4) as pool:
        for row in pool.map(measure,boards):
            print(json.dumps(row,ensure_ascii=False),flush=True)

