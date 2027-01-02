"""Studio lighting adapted from pmndrs/drei Stage soft preset (Drei-LICENSE.txt)."""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.render.film_transparent = True
scene.render.use_persistent_data = True
scene.render.resolution_percentage = 100
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
prefs = bpy.context.preferences.addons['cycles'].preferences
for backend in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
    try:
        prefs.compute_device_type = backend
        prefs.refresh_devices()
    except (TypeError, RuntimeError):
        continue
    if any(d.type == backend for d in prefs.devices):
        for device in prefs.devices:
            device.use = device.type == backend
        scene.cycles.device = 'GPU'
        break

scene.world = bpy.data.worlds.new('Studio')
scene.world.color = (.22, .24, .29)
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
parts = json.loads(Path('geometry.json').read_text())
groups = json.loads(Path('内容.json').read_text(encoding='utf-8-sig'))['layers']
layers = {name:i for i, group in enumerate(groups) for name in group['parts']}
points = np.concatenate([np.reshape(p['xyz'], (-1,3)) for p in parts])
center = (points.max(0)+points.min(0))/2
scale = 2/max(np.ptp(points,axis=0))
objects = []


def surface(name, vertices, faces, rgb):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(((vertices-center)*scale).tolist(), [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = [pow(c/255,2.2) for c in rgb]+[1]
    metal = name.lower().startswith(('dial','trim','encoder','leftport','screw','m2_'))
    shader.inputs['Metallic'].default_value = .93 if metal else .04
    shader.inputs['Roughness'].default_value = .26 if metal else .41
    mesh.materials.append(mat)
    objects.append((obj,layers[name]))
    return obj, mat


for part in parts:
    obj, _ = surface(part['name'],np.reshape(part['xyz'],(-1,3)),
                     np.reshape(part['indices'],(-1,3)).tolist(),part.get('rgb',[128]*3))
    bevel = obj.modifiers.new('Edge highlights','BEVEL')
    bevel.width = .003
    bevel.segments = 3
    bevel.harden_normals = True
    obj.modifiers.new('Normals','WEIGHTED_NORMAL')

if Path('plane.json').exists():
    x,y,z,w,h = json.loads(Path('plane.json').read_text())
    corners = np.array([[x+i*w/2,y+j*h/2,z+.02] for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]])
    target = min(parts, key=lambda p:np.linalg.norm(np.clip([x,y,z],*p['bounds'])-[x,y,z]))
    obj, mat = surface(target['name'],corners,[(0,1,2,3)],[3,4,6])
    uv = obj.data.uv_layers.new()
    for i, coord in enumerate([(0,0),(1,0),(1,1),(0,1)]):
        uv.data[i].uv = coord
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(str(Path('display.png').resolve()))
    shader = mat.node_tree.nodes.get('Principled BSDF')
    mat.node_tree.links.new(tex.outputs['Color'],shader.inputs['Emission Color'])
    shader.inputs['Emission Strength'].default_value = 2.3


def aim(obj, position):
    obj.location = position
    obj.rotation_euler = (-Vector(position)).to_track_quat('-Z','Y').to_euler()


def softbox(position, watts, width, height, color):
    bpy.ops.object.light_add(type='AREA')
    light = bpy.context.object
    aim(light,position)
    light.data.energy = watts
    light.data.shape = 'RECTANGLE'
    light.data.size = width
    light.data.size_y = height
    light.data.color = color


softbox((-2,-4,4),470,4,3,(1,.94,.85))
softbox((-1,3,1.5),360,4,.5,(.66,.79,1))
softbox((3,1,2),220,.45,3,(1,.96,.89))
bpy.ops.object.camera_add()
cam = scene.camera = bpy.context.object
cam.data.type = 'ORTHO'


def shoot(file, azimuth, elevation, spread, width, height, span, samples):
    a,e = map(math.radians,(azimuth,elevation))
    aim(cam,(8*math.sin(a)*math.cos(e),-8*math.cos(a)*math.cos(e),8*math.sin(e)))
    cam.data.ortho_scale = span
    for obj,i in objects:
        obj.location.z = spread*(.5-i/(len(groups)-1))
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.cycles.samples = samples
    scene.render.filepath = str(Path(file).resolve())
    bpy.ops.render.render(write_still=True)


if 'inside' in sys.argv:
    for obj,group in objects:
        obj.hide_render = group < 4
    shoot('interior.png',-24,55,0,1400,1300,3,12)
    sys.exit()

if 'controls' in sys.argv:
    # Near-orthographic face view, with switch travel baked into each pose.
    shoot('face.png',0,88,0,1152,1152,2.25,12)
    for obj,_ in objects:
        if obj.name.startswith('Key'):
            for vertex in obj.data.vertices:
                vertex.co.z -= 3.5*scale
            shoot(obj.name+'.png',0,88,0,1152,1152,2.25,8)
            for vertex in obj.data.vertices:
                vertex.co.z += 3.5*scale
    sys.exit()

selected = set(sys.argv[1:]) - {'proof'}
if not selected or 'photos' in selected:
    shoot('整机.png',-29,51,0,2000,2000,3.05,24)
if 'proof' in sys.argv:
    sys.exit()
if not selected or 'photos' in selected:
    shoot('正面.png',16,22,0,1920,1280,3.15,16)
    shoot('背面.png',198,24,0,1920,1280,3.2,16)
spread = .82*(len(groups)-1)
span = spread+2.2
if not selected or 'exploded' in selected:
    shoot('stack.png',22,17,spread,1600,3000,max(span,5.45),20)
if selected and not selected.intersection({'assembly','movie'}):
    sys.exit()
for i in range(97):
    t = i/96
    amount = (1-math.cos(math.pi*t))/2
    shoot(f'motion-{i}.png',-29+51*t,51-34*amount,spread*amount,
          960,1080,3.12+(span-3.12)*amount,5)

