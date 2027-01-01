"""Read assembly geometry, check positive-volume intersections and render orthographic views."""
import itertools
import json
import sys
from pathlib import Path

import build123d as cad
import numpy as np
from PIL import Image, ImageDraw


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
        pts = np.reshape(part['xyz'], (-1, 3)) @ transform
        faces = pts[np.reshape(part['indices'], (-1, 3))]
        normals = np.cross(faces[:, 1]-faces[:, 0], faces[:, 2]-faces[:, 0])
        normals /= np.maximum(1e-10, np.linalg.norm(normals, axis=1))[:, None]
        light = 0.72 + normals @ [-0.18, -0.32, 0.23]
        tint = [216, 215, 207] if part['id'] % 2 else [177, 189, 198]
        colors.extend(np.clip(light[:, None]*tint, 0, 255).astype(int))
        triangles.extend(faces)
    triangles = np.array(triangles)
    pixels = triangles[:, :, :2]
    lo, hi = pixels.min((0, 1)), pixels.max((0, 1))
    pixels = (pixels-(hi+lo)/2)*min([2100, 1320]/(hi-lo))+[1200, 800]
    image = Image.new('RGB', (2400, 1600), '#f0f2f5')
    canvas = ImageDraw.Draw(image)
    for i in triangles[:, :, 2].mean(1).argsort():
        canvas.polygon(pixels[i].flatten().tolist(), fill=tuple(colors[i]))
    image.resize((1200, 800), Image.Resampling.LANCZOS).save(path)


assembly = cad.import_step(sys.argv[1])
solids = list(assembly.solids())
if not solids or not all(s.is_valid and s.volume > 0 for s in solids):
    raise ValueError('STEP 含无效实体')
parts = [mesh(s, i) for i, s in enumerate(solids)]
if sys.argv[2] == 'render':
    draw(parts, [2, -5, 2], '正面.png')
    draw(parts, [-2, 5, 2], '背面.png')
else:
    report = dict(bounds=dimensions(assembly), count=len(parts), collisions=intersections(solids))
    if len(sys.argv) > 3:
        connector = cad.import_step(sys.argv[3])
        report['connector'] = dimensions(connector)
    Path('检查.json').write_text(json.dumps(report), encoding='utf8')
    Path('mesh.json').write_text(json.dumps(parts), encoding='utf8')
