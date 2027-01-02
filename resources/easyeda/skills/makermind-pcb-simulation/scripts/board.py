"""Two-layer EasyEDA snapshot + matched positive Gerbers. Coordinates in mm."""
import json
import math
import zipfile
from pathlib import Path

import numpy as np
import shapely as sh
from gerbonara import GerberFile
from shapely.affinity import rotate

MM = .0254


def point(item):
    return sh.Point(item['x'] * MM, item['y'] * MM)


def primitive(p):
    kind = type(p).__name__
    if kind == 'Circle':
        return sh.Point(p.x, p.y).buffer(p.r)
    if kind == 'Rectangle':
        rect = sh.box(p.x-p.w/2, p.y-p.h/2, p.x+p.w/2, p.y+p.h/2)
        return rotate(rect, -p.rotation, use_radians=True)
    if kind == 'ArcPoly':
        if any(p.arc_centers):
            raise ValueError('曲线多边形需先离散')
        return sh.Polygon(p.outline).buffer(0)
    if kind == 'Line':
        line = sh.LineString([(p.x1,p.y1),(p.x2,p.y2)])
    elif kind == 'Arc':
        a = math.atan2(p.y1-p.cy,p.x1-p.cx)
        b = math.atan2(p.y2-p.cy,p.x2-p.cx)
        sweep = (b-a) % math.tau
        if p.clockwise:
            sweep -= math.tau
        angle = np.linspace(a,a+(sweep or math.tau),65)
        r = math.hypot(p.y1-p.cy,p.x1-p.cx)
        line = sh.LineString(np.c_[p.cx+r*np.cos(angle),p.cy+r*np.sin(angle)])
    else:
        raise ValueError(kind)
    return line.buffer(p.width/2)


def copper(archive, suffix):
    name, = [n for n in archive.namelist() if n.upper().endswith(suffix)]
    layer = GerberFile.from_string(archive.read(name).decode('utf-8-sig'))
    result = sh.Polygon()
    batch = []
    dark = True
    for obj in layer.objects:
        for p in obj.to_primitives():
            if dark != p.polarity_dark:
                group = sh.union_all(batch)
                result = result.union(group) if dark else result.difference(group)
                batch.clear()
                dark = p.polarity_dark
            batch.append(primitive(p))
    group = sh.union_all(batch)
    return (result.union(group) if dark else result.difference(group)).simplify(.004)


class Board:
    def __init__(self, snapshot, gerber):
        self.data = json.loads(Path(snapshot).read_text(encoding='utf-8-sig'))
        self.parts = {c['designator']:c for c in self.data['Component'] if c.get('designator')}
        with zipfile.ZipFile(gerber) as archive:
            self.layers = [copper(archive,s) for s in ('.GTL','.GBL')]
        self.pads = self.data['Pad']
        self.vias = self.data['Via'] + [dict(p,holeDiameter=p['hole'][1]) for p in self.pads
            if p['layer']==12 and p['net'] and p.get('hole') and p.get('metallization')]

    def terminal(self, ref, net):
        pads = [p for p in self.pads if p['net']==net and
                p['primitiveId'].startswith(self.parts[ref]['primitiveId'])]
        if not pads:
            raise ValueError(f'{ref} 缺少 {net} 焊盘')
        return dict(pads[0],layer=1 if pads[0]['layer']==12 else pads[0]['layer'])

    def polygons(self, layer, net):
        seeds = [point(p) for p in self.pads+self.vias
                 if p.get('layer',12) in (layer,12) and p['net']==net]
        others = [point(p) for p in self.pads+self.vias
                  if p.get('layer',12) in (layer,12) and p['net'] and p['net']!=net]
        selected = []
        for poly in sh.get_parts(self.layers[layer-1]):
            if sh.intersects(poly,seeds).any():
                if sh.intersects(poly,others).any():
                    raise ValueError('铜面跨网，检查快照与制造文件')
                selected.append(poly)
        return sh.MultiPolygon(selected)


def triangle_laplacian(mesh):
    """Assemble both directions of each edge from the same triangle weight."""
    from scipy.sparse import coo_matrix

    xy = np.asarray([(v.p.x, v.p.y) for v in mesh.vertices])
    faces = np.asarray([[mesh.vertices.to_index(v) for v in face.vertices]
                        for face in mesh.faces if not face.is_boundary])
    if not faces.size or faces.shape[1] != 3:
        raise ValueError('铜面未形成三角网格')
    rows, cols, weights = [], [], []
    for corner in range(3):
        a, b, c = np.roll(faces, corner, axis=1).T
        ab = xy[b] - xy[a]
        ac = xy[c] - xy[a]
        area2 = np.abs(ab[:, 0]*ac[:, 1] - ab[:, 1]*ac[:, 0])
        if np.any(area2 < 1e-12):
            raise ValueError('铜面存在退化三角形')
        weight = np.sum(ab*ac, axis=1) / (2*area2)
        rows.extend((b, c, b, c))
        cols.extend((c, b, b, c))
        weights.extend((weight, weight, -weight, -weight))
    matrix = coo_matrix((np.concatenate(weights), (np.concatenate(rows), np.concatenate(cols))),
                        shape=(len(xy), len(xy)))
    matrix.sum_duplicates()
    return matrix


def solve_path(board, net, source, sink, step, thickness, copper_um, via_um):
    import problem as pr
    import mesh_pure
    import solver
    sigma = 1/1.724e-5
    layers = [pr.Layer(board.polygons(i,net),str(i),sigma*copper_um/1000) for i in (1,2)]
    networks = []
    for via in board.vias:
        if via['net'] != net:
            continue
        a,b = [pr.Connection(layer,point(via)) for layer in layers]
        resistance = thickness/(sigma*math.pi*via['holeDiameter']*MM*via_um/1000)
        networks.append(pr.Network([a,b],[pr.Resistor(a.node_id,b.node_id,resistance)]))
    pads = [board.terminal(ref,net) for ref in (source,sink)]
    a,b = [pr.Connection(layers[p['layer']-1],point(p)) for p in pads]
    networks.append(pr.Network([a,b],[pr.CurrentSource(b.node_id,a.node_id,1.)]))
    # The PCB worker uses symmetric element assembly for all its networks.
    solver.laplace_operator = triangle_laplacian
    solution = solver.solve(pr.Problem(layers,networks),
                            mesh_pure.Mesher.Config(maximum_size=step,variable_size_maximum_factor=1.))
    samples = []
    triangles = []
    for i,layer in enumerate(solution.layer_solutions,1):
        for potential in layer.potentials:
            offset = len(samples)
            for face in potential.mesh.faces:
                if not face.is_boundary:
                    triangles.append([offset+potential.mesh.vertices.to_index(v) for v in face.vertices])
            samples.extend((v.p.x,v.p.y,potential[v],i) for v in potential.mesh.vertices)
    samples = np.array(samples)
    def voltage(pad):
        subset = samples[samples[:,3]==pad['layer']]
        distances = np.linalg.norm(subset[:,:2]-point(pad).coords[0],axis=1)
        if distances.min() > .01:
            raise ValueError('端口未落入网格')
        return subset[distances.argmin(),2]
    samples[:,2] = voltage(pads[0])-samples[:,2]
    resistance = voltage(pads[1])
    if not np.isfinite(samples).all() or resistance <= 0 or solution.solver_info.residual_norm > 1e-6 or abs(solution.solver_info.ground_node_current)>1e-6:
        raise ValueError(f'{net} 求解未收敛 {resistance} {solution.solver_info}')
    return resistance, samples, np.asarray(triangles)
