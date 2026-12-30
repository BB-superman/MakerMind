"""Experimental two-layer profile selection for the pinned open planner."""


def select_profile(board, revision=2):
    pads = [p for p in board["copper"] if p["kind"] == "pad"]
    through = sum(len(p["layers"]) == 2 for p in pads)
    # Through pads already offer free layer changes. Avoid extra pin escapes.
    if through * 2 >= len(pads):
        return {}
    # Dense mechanical perforations leave fewer escape channels on both layers.
    if revision >= 2 and sum(not h["plated"] for h in board["holes"]) * 3 >= len(pads):
        return {}
    return {"adaptive": True, "localGrid": True, "twoLayerStrategy": "pin-first"}

