"""Frozen EAGLE development split. No author routes or partial net plans are scored."""
import hashlib, json, sys, time, copy
from pathlib import Path
from collections import Counter
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/"local-data/whole-eagle"
sys.path.insert(0,str(CACHE/"scripts"))
sys.path.insert(0,str(ROOT/"resources/easyeda/skills/makermind-hardware/scripts"))
from routing_profile import select_profile
import benchmark_board_corpus as engine
from plan_board_routes import inventory

def fingerprint(obj):
    return hashlib.sha256(json.dumps(obj,sort_keys=True,separators=(",",":")).encode()).hexdigest()

def prepare(meta,row):
    raw=(CACHE/(meta["blob"]+".brd")).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=meta["sha256"]: raise ValueError("SHA mismatch")
    root=ET.fromstring(raw).find("drawing/board")
    signals=root.findall("signals/signal")
    names=[s.get("name") for s in signals if len(s.findall("contactref"))>=2]
    row.update(signals=len(signals),multiPin=len(names),singleOrEmpty=len(signals)-len(names))
    key=meta["blob"]
    engine.CASES[key]=dict(sha256=meta["sha256"],nets=sorted(names))
    board,req,coverage=engine.normalize(key,raw)
    row["coverage"]=coverage
    if coverage["physicalPads"]!=meta["pads"]: raise ValueError("Pad inventory mismatch")
    counts=Counter(o["net"] for o in board["copper"] if o["kind"]=="pad" and o["net"])
    if set(names)!={n for n,c in counts.items() if c>=2}: raise ValueError("Net inventory mismatch")
    params={p.get("name"):p.get("value") for p in root.findall("designrules/param")}
    classes={c.get("number"):c for c in root.findall("classes/class")}
    dim=engine.dim
    for s in signals:
        name=s.get("name")
        if name in req["widths"]:
            req["widths"][name]=max(0.2,dim(params["msWidth"]),dim(classes[s.get("class","0")].get("width","0")))
    rules=req["rules"]
    drill=max(0.3,dim(params["msDrill"]),*(dim(c.get("drill","0")) for c in classes.values()))
    ring=max(dim(params["rlMinViaOuter"]),drill*float(params["rvViaOuter"]))
    rules.update(viaHole=drill,viaDiameter=max(0.7,drill+2*ring))
    gap=max(*rules["clearanceByNet"].values(),*[dim(c.get("value")) for c in root.findall("classes/class/clearance")],
            *[dim(params[k]) for k in ("mdSmdPad","mdSmdSmd","mdPadPad") if k in params])
    rules["clearanceByNet"]=dict.fromkeys(rules["clearanceByNet"],gap)
    req.update(maxAttempts=768,maxExpandedTotal=48000)
    row.update(inputHash=fingerprint([board,req]),gap=gap,drill=drill,widths=sorted(set(req["widths"].values())))
    _,jobs,_,_=inventory(board,req)
    row["edges"]=sum(map(len,jobs.values()))
    return board,req

def run(board,req,mode):
    b,r=copy.deepcopy((board,req))
    if mode in ("makermind","mm2"): r.update(select_profile(b,1 if mode=="makermind" else 2))
    elif mode!="baseline": r["adaptive"]=True
    if mode.startswith("pin-"): r["twoLayerStrategy"]=mode
    start=time.perf_counter()
    out=dict(mode=mode,profile={k:v for k,v in r.items() if k not in req})
    try:
        plan=engine.solve(b,r)
        out.update(bestCompleted=len(plan["bestCompletedNets"]),status=plan["status"],unresolved=plan["unresolved"],expansions=plan["expansions"],
                   attempts=len(plan["attempts"]),reasons=dict(Counter(a.get("reason") for a in plan["attempts"])))
        if plan["connections"]:
            if plan["unresolved"] or len(plan["connections"])!=plan["requestedEdges"] or any(c.get("widthFallbackUsed") for c in plan["connections"]):
                raise ValueError("Incomplete or changed width")
            metrics=engine.replay(b,r,plan["connections"])
            if metrics!=plan["metrics"]: raise ValueError("Replay mismatch")
            (CACHE/(fingerprint(plan["connections"])+".json")).write_text(json.dumps(plan["connections"]))
            out.update(metrics=metrics,planHash=fingerprint(plan["connections"]),replayed=True)
    except Exception as e: out.update(status="error",error=str(e))
    out["elapsedMs"]=round((time.perf_counter()-start)*1000)
    return out

def measure(m):
    row={k:m[k] for k in ("repo","family","blob","sha256","tier","pads","layers")}
    try:
        board,req=prepare(m,row)
        row["runs"]=[run(board,req,mode) for mode in sys.argv[1:]]
    except Exception as e: row["blocked"]=str(e)
    return row

if __name__=="__main__":
    from concurrent.futures import ProcessPoolExecutor,as_completed
    records=[json.loads(line) for line in (ROOT/"benchmarks/hardware/boards.jsonl").read_text().splitlines()]
    with ProcessPoolExecutor(max_workers=4) as pool:
        jobs=[pool.submit(measure,m) for m in records if m["split"]=="development" and m["path"].endswith(".brd")]
        for job in as_completed(jobs):
            print(json.dumps(job.result(),ensure_ascii=False),flush=True)


