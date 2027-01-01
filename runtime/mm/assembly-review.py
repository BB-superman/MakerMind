"""Read assembly geometry, check positive-volume intersections and render orthographic views."""
import itertools
import json
import sys
from pathlib import Path

import build123d as cad
import numpy as np
from PIL import Image


def dimensions(shape):
    box = shape.bounding_box()
    return [list(box.min), list(box.max)]


def mesh(shape, index):
    points, faces = shape.tessellate(0.08, 0.22)
    return dict(id=index, name=shape.label or str(index), bounds=dimensions(shape),
                xyz=np.array([list(p) for p in points]).ravel().tolist(),
                indices=np.array(faces).ravel().tolist())


def intersections(solids):
    boxes = np.array([dimensions(s) for s in solids])
    hits = []
    for i, j in itertools.combinations(range(len(solids)), 2):
        overlap = np.minimum(boxes[i, 1], boxes[j, 1]) - np.maximum(boxes[i, 0], boxes[j, 0])
        if overlap.min() < 0.0001:
            continue
        common = solids[i].intersect(solids[j])
        if common:
            volume = sum(item.volume for item in common)
            if volume > 0.0001:
                hits.append(dict(parts=[i, j], volume=volume))
    return hits


def draw(parts, view, path):
    eye = np.array(view, dtype=float)
    eye /= np.linalg.norm(eye)
    side = np.cross([0, 0, 1], eye)
    side /= np.linalg.norm(side)
    transform = np.stack([side, np.cross(side, eye), eye], axis=1)
    triangles, colors = [], []
    for part in parts:
        if part['name'] in hidden:
            continue
        pts = np.reshape(part['xyz'], (-1, 3)) @ transform
        faces = pts[np.reshape(part['indices'], (-1, 3))]
        normals = np.cross(faces[:, 1]-faces[:, 0], faces[:, 2]-faces[:, 0])
        normals /= np.maximum(1e-10, np.linalg.norm(normals, axis=1))[:, None]
        light = 0.76 + normals @ [0.1, -0.25, -0.14]
        tint = part.get('rgb', [194, 201, 205])
        colors.extend(np.clip(light[:, None]*tint, 0, 255).astype(int))
        triangles.extend(faces)
    triangles = np.array(triangles)
    lo, hi = triangles[:, :, :2].min((0, 1)), triangles[:, :, :2].max((0, 1))
    scale = min([2100, 1320]/(hi-lo))
    triangles[:, :, :2] = (triangles[:, :, :2]-(hi+lo)/2)*scale+[1200, 800]
    pixels = np.full((1600, 2400, 3), [229, 234, 239], dtype=np.uint8)
    depth = np.full(pixels.shape[:2], -np.inf)
    for (a, b, c), color in zip(triangles, colors):
        ab, ac = b-a, c-a
        det = ab[0]*ac[1]-ab[1]*ac[0]
        if det >= -1e-9:
            continue
        x, y = np.ceil(np.minimum(np.minimum(a, b), c)[:2]).astype(int)
        right, bottom = np.floor(np.maximum(np.maximum(a, b), c)[:2]).astype(int)+1
        if x >= right or y >= bottom:
            continue
        dy, dx = np.ogrid[y:bottom, x:right]
        dx, dy = dx-a[0], dy-a[1]
        u = (dx*ac[1]-dy*ac[0])/det
        v = (dy*ab[0]-dx*ab[1])/det
        z = a[2]+u*ab[2]+v*ac[2]
        block = depth[y:bottom, x:right]
        mask = (u>=-1e-8) & (v>=-1e-8) & (u+v<=1.00000001) & (z>block)
        block[mask] = z[mask]
        pixels[y:bottom, x:right][mask] = color
    image = Image.fromarray(pixels)
    image.resize((1200, 800), Image.Resampling.LANCZOS).save(path)


assembly = cad.import_step(sys.argv[1])
solids = list(assembly.solids())
if not solids or not all(s.is_valid and s.volume > 0 for s in solids):
    raise ValueError('STEP 含无效实体')
parts = [mesh(s, i) for i, s in enumerate(solids)]
if sys.argv[2] in ('render', 'product'):
    hidden = set(json.loads(sys.argv[3])) if len(sys.argv)>3 else set()
    if assembly.children:
        parts = []
        def visit(shape):
            if shape.children:
                for child in shape.children:
                    visit(child)
            else:
                for solid in shape.solids():
                    data = mesh(solid, len(parts))
                    data['name'] = shape.label
                    if shape.color:
                        data['rgb'] = [255*c for c in tuple(shape.color)[:3]]
                    parts.append(data)
        visit(assembly)
    if sys.argv[2] == 'product':
        if len(parts) < 2:
            raise ValueError('请选择整机装配体')
        Path('geometry.json').write_text(json.dumps(parts), encoding='utf8')
        if len(sys.argv) > 4:
            spec = json.loads(sys.argv[4])
            frame = Image.open(spec['file']).convert('RGB')
            frame.save('屏幕示例.png')
            if 'crop' in spec:
                frame = frame.crop(spec['crop'])
            frame.save('display.png')
            Path('plane.json').write_text(json.dumps(spec['plane']))

        layers = json.loads(Path('内容.json').read_text(encoding='utf8'))['layers']
        if not 2 <= len(layers) <= 10:
            raise ValueError('请将装配体分为 2 至 10 层')
        names = [name for layer in layers for name in layer['parts']]
        if len(set(names)) != len(names) or set(names) != {p['name'] for p in parts}:
            raise ValueError('请逐层核对装配零件名称 ' + str(set(names) ^ {p['name'] for p in parts}))
        sys.exit(0)
    draw(parts, [2, -5, 2], '正面.png')
    draw(parts, [-2, 5, 2], '背面.png')
else:
    report = dict(bounds=dimensions(assembly), count=len(parts), collisions=intersections(solids))
    if len(sys.argv) > 3:
        connector = cad.import_step(sys.argv[3])
        report['connector'] = dimensions(connector)
    Path('检查.json').write_text(json.dumps(report), encoding='utf8')
    Path('mesh.json').write_text(json.dumps(parts), encoding='utf8')
