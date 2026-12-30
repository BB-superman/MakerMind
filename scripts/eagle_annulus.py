"""Validate copper actually connecting an outer-layer polygon to a through pad."""

def plated_extension(parent, polygon, holes):
    from build_ground_plane import shape
    from shapely import union_all

    if parent["layers"] != [1, 2] or polygon["layers"] not in ([1], [2]):
        return False
    barrel = holes.get(parent["id"] + ":drill")
    if not barrel or not barrel["plated"] or barrel["net"] != parent["net"] or parent["net"] != polygon["net"]:
        return False
    pad = shape(parent)
    hole = shape(barrel)
    if not pad.contains_properly(hole):
        return False
    # Hole-only intersections cannot carry current. Reject split copper.
    drills = union_all([shape(h) for h in holes.values()])
    ring = pad.difference(drills)
    face = shape(polygon).difference(drills)
    return (ring.geom_type == face.geom_type == "Polygon"
            and ring.intersection(face).area > 1e-8)
