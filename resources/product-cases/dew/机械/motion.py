"""Check 0–0.50 mm travel using the swept volume of every axial extrusion."""
from pathlib import Path
import json
import cadquery as cq

model = cq.Assembly.load(str(Path(__file__).with_name('DewAir.step')))
parts = {}
for node in model.objects.values():
    if node.obj is not None:
        parts[node.name] = node.toCompound().Solids()
counts = {name: len(items) for name, items in parts.items()}
print(counts, flush=True)
if counts.get("PCBA") != 297 or sum(counts.values()) != 322:
    raise ValueError("Incomplete or changed assembly. Review the solid counts.")
if any(counts.get(name) != 1 for name in ("Face", "Tray", "Stand", "ActiveArea", "Pouch")):
    raise ValueError("Missing shell, display or battery geometry.")

def overlap(a,b):
    return all(getattr(a,k+'max') > getattr(b,k+'min')+1e-5 and
               getattr(b,k+'max') > getattr(a,k+'min')+1e-5 for k in 'xyz')

results=[]
for i,(x,y) in enumerate([(49.022,22.86),(30.48,-13.97),(42.418,-13.97),(54.356,-13.97)]):
    name='Button'+str(i)
    button,=parts[name]
    # Every vertical section of these extrusions is thicker than the stroke.
    travel=.50
    swept=button.fuse(button.translate((0,0,-travel))).clean()
    bounds=swept.BoundingBox()
    contact=[]
    conflicts=[]
    for ref,items in parts.items():
        if ref==name:
            continue
        for idx,item in enumerate(items):
            box=item.BoundingBox()
            if not overlap(bounds,box):
                continue
            volume=item.intersect(swept).Volume()
            if volume<1e-6:
                continue
            if (ref=='PCBA' and abs((box.xmin+box.xmax)/2-x)<.01
                and abs((box.ymin+box.ymax)/2-y)<.01 and abs(box.zmax-3.35)<.01):
                gap=button.BoundingBox().zmin-box.zmax
                contact.append(dict(gap=round(gap,4),compression=round(travel-gap,4)))
            else:
                conflicts.append((ref,idx,round(volume,5)))
    results.append(dict(button=name,contact=contact,conflicts=conflicts))
    print(results[-1],flush=True)
Path(__file__).with_name('motion.json').write_text(json.dumps(results,indent=2))
assert all(len(row['contact'])==1 and not row['conflicts'] for row in results)


