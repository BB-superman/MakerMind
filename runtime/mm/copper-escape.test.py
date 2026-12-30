import runpy
import unittest
from pathlib import Path

router = runpy.run_path(str(Path(__file__).with_name("copper-check.py")))
route = router["route_all"]


def pad(key, net, x, y, width=1, height=1, layer=1, shape="RECT"):
    return dict(id=key, net=net, x_mm=x, y_mm=y, width_mm=width, height_mm=height,
                layer_id=layer, pad_shape=shape, angle_deg=0)


def board(*pads, keepouts=()):
    return dict(bounds_mm=[0,0,12,8], pads=list(pads), lines=[], vias=[], keepouts_mm=keepouts)


class Escape(unittest.TestCase):
    def assert_clear(self, b, result):
        self.assertTrue(result["complete"], result.get("reason"))
        replay = router["apply_copper"](b,result["tracks"],result["vias"])
        self.assertFalse(router["check"](replay)["opens"])
        objects = router["geometry"](replay)
        for t in objects:
            if t["kind"] == "pad":
                continue
            for other in objects + router["keepouts"](b):
                if t["net"] != other["net"] and set(t["layers"]) & set(other["layers"]):
                    self.assertGreaterEqual(t["shape"].distance(other["shape"]), 0.254)

    def test_ground_preview(self):
        b = board(pad("A","S",1,4),pad("B","S",11,4),pad("G1","GND",6,4),pad("G2","GND",6,1))
        self.assertTrue(route(dict(b,ground_plane=True))["complete"])
        b["ground_plane"]="GND"
        r = route(b)
        self.assertFalse(r["complete"])
        self.assertFalse(r["tracks"] or r["vias"])
        self.assertTrue(r["report"]["groundPending"])
        self.assertFalse(r["report"]["signalOpens"])
        self.assertTrue(all(e["net"]!="GND" for e in r["history"]+r["previewTracks"]+r["previewVias"]))
        replay = router["apply_copper"](b,r["previewTracks"],r["previewVias"])
        self.assertEqual(set(router["check"](replay)["opens"]),{"GND"})
        self.assertFalse(router["check"](replay)["shorts"])
        self.assertGreater(len(r["previewTracks"][0]["points"]),2)

    def test_ground_preview_failed_signal(self):
        b = board(pad("A","S",1,4),pad("B","S",11,4),pad("G","GND",6,4,height=8,layer=12))
        r = route(dict(b,ground_plane="GND"))
        self.assertIn("S",r["report"]["signalOpens"])
        self.assertFalse(r["complete"] or r["previewTracks"] or r["previewVias"])

    def test_plane_chamfers(self):
        for end in [(1,1),(9,4),(4,9),(8,8),(-8,-8)]:
            for p in router["bridges"]((0,0),end,True):
                self.assertEqual(p,router["clean_path"](p))
                self.assertTrue(router["legal_diagonals"](p))
        self.assertFalse(router["legal_diagonals"](router["clean_path"]([(0,0),(1,1),(2,2),(3,3)])))

    def test_through_layer_and_unconnected_obstacle(self):
        a,b = [pad(k,"SCL",x,4,layer=12,shape="OVAL") for k,x in (("A",1),("B",11))]
        barrier = pad("NC","",6,4,height=8,shape="OVAL")
        source = board(a,b,barrier)
        result = route(source)
        self.assert_clear(source,result)
        self.assertEqual(result["tracks"][0]["layer"],2)
        self.assertFalse(result["vias"])
        barrier["layer_id"] = 12
        failed = route(source)
        self.assertFalse(failed["complete"])
        self.assertEqual(failed["tracks"],[])
        self.assertIn("SCL",failed["reason"])

    def test_keepout_applies_to_detour_and_underpass(self):
        a,b = pad("A","D",1,4),pad("B","D",11,4)
        source = board(a,b,keepouts=[[5,3,7,5]])
        self.assert_clear(source,route(source))
        source["keepouts_mm"] = [[5,0,7,8]]
        self.assertIsNone(router["underpass"](source,"D",(1,4),(11,4)))
        self.assertFalse(router["repair"](source)["tracks"])
        self.assertFalse(route(source)["complete"])

    def test_no_via_in_keepout(self):
        source = board(pad("A","D",1,4),pad("B","D",11,4),
                       pad("NC","",6,4,height=8),keepouts=[[2,3.8,2.5,4.2]])
        result = route(source)
        self.assert_clear(source,result)
        self.assertEqual(len(result["vias"]),2)

    def test_single_sided_escape(self):
        source = board(pad("A","D",4,4,.25,.7),pad("B","D",10,4),
                       pad("NC","",3.5,4,.25,.7))
        result = route(source)
        self.assert_clear(source,result)
        event = result["report"]["terminalConflicts"][0]
        self.assertEqual(event["constraint"],"single-sided")
        self.assertGreater(event["offset_mm"][0],4)

    def test_bilateral_offset_requires_actual_overlap(self):
        source = board(pad("A","D",4,4,.25,.7),pad("B","D",4,1),
                       pad("L","",3.5,4,.25,.7),pad("R","",4.5,4,.25,.7))
        result = route(source)
        self.assert_clear(source,result)
        self.assertEqual(result["report"]["terminalConflicts"][0]["constraint"],"bilateral")
        for p in source["pads"]:
            p["width_mm"] = .3
        blocked = route(source)
        self.assertFalse(blocked["complete"])
        self.assertNotIn("offset_mm",blocked["report"]["terminalConflicts"][0])

    def test_rebuild_from_blank_with_isolated_terminals_first(self):
        xy = [(11,3),(11,1),(5,1),(5,7),(3,3),(9,1)]
        source = board(*(pad(f"P{i}",str(i//2),x,y) for i,(x,y) in enumerate(xy)))
        original = route(source,allow_vias=False,max_passes=1)
        self.assertFalse(original["complete"])
        self.assertEqual(original["tracks"],[])
        result = route(source,allow_vias=False)
        self.assert_clear(source,result)
        search = result["search"]
        self.assertEqual(search["inputHash"],original["search"]["inputHash"])
        self.assertEqual(search["selected"],"isolated-first")
        first, second = search["passes"]
        self.assertEqual(first["opens"],original["report"]["opens"])
        self.assertEqual(second["prioritized"],["P4","P5"])
        self.assertEqual(second["opens"],{})
        self.assertFalse(result["vias"])
        self.assertFalse(source["lines"])

    def test_failed_search_retains_evidence_and_budget(self):
        source = board(pad("A","3V3",1,4),pad("B","3V3",11,4),keepouts=[[5,0,7,8]])
        result = route(source)
        self.assertFalse(result["complete"])
        self.assertFalse(result["tracks"] or result["vias"])
        limits = result["search"]["budget"]
        self.assertEqual(len(result["search"]["passes"]),limits["maxPasses"])
        for run in result["search"]["passes"]:
            self.assertIn("3V3",run["opens"])
            self.assertEqual(run["missingLinks"],1)
            self.assertLessEqual(run["expandedTrace"],limits["tracePerNet"])
            self.assertLessEqual(run["expandedUnderpass"],limits["underpassPerNet"])
        with self.assertRaises(ValueError):
            route(source,max_passes=4)

    def test_duplicate_terminal_does_not_loop(self):
        a = pad("A","D",1,1)
        self.assertIn("duplicate",route(board(a,pad("A","D",2,2)))["reason"])
        self.assertIn("coincident",route(board(a,pad("B","D",1,1)))["reason"])
        self.assertIn("short",route(board(a,pad("B","GND",1,1)))["reason"])


if __name__ == "__main__":
    unittest.main()
