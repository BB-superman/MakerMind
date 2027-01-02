"""Render the four original CAM films in the Atlas geometry environment."""
from pathlib import Path
from zipfile import ZipFile
import sys
from atlas_render.step_studio.camlib import layer
from PIL import Image, ImageDraw
import shapely

with ZipFile(sys.argv[1]) as archive:
    for index, suffix in enumerate(['GTL', 'G1', 'G2', 'GBL']):
        name, = [key for key in archive.namelist() if key.endswith('.'+suffix)]
        copper = layer(archive, name)
        outline = shapely.box(0, 0, 90, 85)
        print(name, copper.bounds, copper.difference(outline).area)
        if copper.is_empty or not outline.covers(copper):
            raise ValueError('铜面与当前板框不匹配')
        image = Image.new('RGB', (1800, 1700), '#152735')
        draw = ImageDraw.Draw(image)
        def points(ring):
            return [(x*20, (85-y)*20) for x,y in ring.coords]
        for polygon in sorted(shapely.get_parts(copper), key=lambda p:-p.area):
            draw.polygon(points(polygon.exterior), '#e9a262')
            for hole in polygon.interiors:
                draw.polygon(points(hole), '#152735')
        image.save(Path('Cu'+str(index)+'.png'))
