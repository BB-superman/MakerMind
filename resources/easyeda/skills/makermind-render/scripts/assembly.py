"""Extract a STEP assembly in world coordinates for the desktop viewer."""
import json
import sys
import cadquery as cq

assembly = cq.Assembly.load(sys.argv[1])
parts = []
for shape, name, location, color in assembly:
    for solid in shape.moved(location).Solids():
        points, faces = solid.tessellate(0.05, 0.18)
        if not faces:
            continue
        parts.append({
            'name': name.split('/')[-1],
            'color': color.toTuple() if color else [0.7, 0.75, 0.78, 1],
            'positions': [round(x, 5) for point in points for x in point.toTuple()],
            'indices': [i for face in faces for i in face],
        })
if not parts:
    raise ValueError('STEP 文件中没有实体')
print(json.dumps(parts, separators=(',', ':')))
