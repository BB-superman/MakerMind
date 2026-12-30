"""Check persisted V4 fill polygons and thermal spokes, never pour commands alone."""
import json
import math
import runpy
import sys
from pathlib import Path

from shapely import LineString, Polygon

legacy = runpy.run_path(str(Path(__file__).with_name("ground-analysis.py")))
measure = runpy.run_path(str(Path(__file__).with_name("measure-copper.py")))["measure"]


def inspect(board, rules, fills):
    if set(fills) != {"1", "2"}:
        raise ValueError("missing filled face")
    pours = []
    for layer, rows in fills.items():
        if not any(row["fill"] for row in rows):
            raise ValueError("missing filled polygon")
        for row in rows:
            paths = [legacy["points"](nodes) for nodes in row["path"]]
            if row["fill"] and row["strokeWidth"] == 0:
                for path in paths:
                    if math.dist(path[0], path[-1]) > 1e-10:
                        raise ValueError("open copper boundary")
                    path[-1] = path[0]
                shape = Polygon(paths[0], paths[1:])
            elif not row["fill"] and row["strokeWidth"] > 0 and len(paths) == 1:
                shape = LineString(paths[0]).buffer(row["strokeWidth"] * legacy["UNIT"] / 2, quad_segs=64)
            else:
                raise ValueError("unsupported copper style")
            if not shape.is_valid or shape.is_empty:
                raise ValueError("invalid copper shape")
            pours.append(dict(net="GND", layer=int(layer), filled=True,
                              outer=list(shape.exterior.coords), holes=[list(r.coords) for r in shape.interiors]))
    return measure(dict(board, pours=pours), rules, "postPour")


if __name__ == "__main__":
    print(json.dumps(inspect(**json.load(sys.stdin)), allow_nan=False))
