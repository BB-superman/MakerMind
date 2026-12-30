import os,json,glob,pathlib,copy,subprocess,sys,runpy,tempfile
d=pathlib.Path(os.environ["MMCOMPARE"])
py=sys.executable
check=runpy.run_path("runtime/mm/copper-check.py")["check"]
for case in ["897","438","9c09","open","short","thin","overlap"]:
 b=json.load(open(glob.glob("local-data/carriers/"+(case if case in ["897","438","9c09"] else "438")+"*/layout-board.json")[0]))
 if case=="open":b["lines"].pop(0)
 if case=="short":b["lines"][0]["end_mm"][0]=8.89
 if case=="thin":b["lines"][0]["width_mm"]=0.0508
 if case=="overlap":
  for p in b["pads"]+b["components"]:
   if p["designator"]=="J2":p["y_mm"]=5.588
 c=check(b)
 print(case,len(c["opens"]),len(c["shorts"]),end=" ")
 comps=[dict(id=a["id"],pads=[dict(xMm=p["x_mm"],yMm=p["y_mm"],widthMm=p["width_mm"],heightMm=p["height_mm"]) for p in b["pads"] if p["designator"]==a["id"]]) for a in b["components"]]
 with tempfile.TemporaryDirectory() as tmp:
  f=pathlib.Path(tmp)/"b.json"
  f.write_text(json.dumps(dict(schema="placement-collision/v1",components=comps)))
  r=subprocess.run([py,"-I",d/"easyeda-pcb-design/scripts/check_placement_collision.py",f,"--out",f.with_name("out.json")],capture_output=True)
  print(json.loads(r.stdout).get("collisions",r.stdout[:110]),end=" ")
  components=[dict(designator=a["id"],x=a["x_mm"]/.0254,y=a["y_mm"]/.0254,layer=1,pads=[dict(num=p["pad_num"],net=p["net"],x=p["x_mm"]/.0254,y=p["y_mm"]/.0254) for p in b["pads"] if p["designator"]==a["id"]]) for a in b["components"]]
  for item,comp in zip(components,comps):
   for axis,size,field in [("x","widthMm","w"),("y","heightMm","h")]:
    item[field]=2*max(abs(p[axis+"Mm"]/.0254-item[axis])+p[size]/.0508 for p in comp["pads"])
  traces=[dict(net=t["net"],layer=t["layer_id"],x1=t["start_mm"][0]/.0254,y1=t["start_mm"][1]/.0254,x2=t["end_mm"][0]/.0254,y2=t["end_mm"][1]/.0254,width=t["width_mm"]/.0254) for t in b["lines"]]
  f.write_text(json.dumps(dict(board=dict(width_mil=1600,height_mil=1100,copper_layers=2),components=components,traces=traces,vias=[])))
  r=subprocess.run([py,"-I","-X","utf8",d/"jlc-pcb-layout-skill/jlc-pcb-layout/scripts/check.py",f,"--json"],capture_output=True)
  if r.stdout:
   out=json.loads(r.stdout)
   print(out["summary"],set(i["rule"] for i in out["items"] if i["severity"]=="FAIL"))
  else:print(r.stderr[-120:])

