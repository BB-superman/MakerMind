import runpy
import unittest
from pathlib import Path

fixtures = runpy.run_path(str(Path(__file__).with_name("copper-escape.test.py")))
pad, board, router = (fixtures[k] for k in ("pad","board","router"))


class Congestion(unittest.TestCase):
    def test_bent_exit(self):
        b = board(pad("A","S",4,4,.5,.5),pad("B","S",10,4),
                  pad("L","GND",3,4,.5,4),pad("T","GND",4,3,1,.4),
                  pad("D","GND",4,5,1,.4),pad("R","GND",6,4,.4,.4))
        args = ("S",[4,4],[10,4])
        self.assertIsNone(router["underpass"](b,*args))
        b["ground_plane"]="GND"
        tracks,vias = router["underpass"](b,*args)
        self.assertEqual(len(tracks[0]["points"]),3)
        replay = router["apply_copper"](b,tracks,vias)
        self.assertEqual(set(router["check"](replay)["opens"]),{"GND"})
        objects = router["geometry"](replay)
        for t in objects:
            if t["kind"]!="pad":
                for other in objects:
                    if t["net"]!=other["net"] and set(t["layers"]) & set(other["layers"]):
                        self.assertGreaterEqual(t["shape"].distance(other["shape"]),.254)
        for track in tracks:
            self.assertTrue(router["legal_diagonals"]([[c*.0254 for c in p] for p in track["points"]]))

    def test_reserve_cross_island_pair(self):
        b = board(*(pad(k,"S",x,4) for k,x in zip("ABCD",(1,3,8,10))))
        b["ground_plane"]="GND"
        ids = [o["id"] for o in router["geometry"](b)]
        r = router["_route_once"](b,True,set(),False,[("S",[ids[:2],ids[2:]])])
        self.assertEqual(r["history"][0]["pads"],ids[1:3])
        self.assertFalse(r["complete"] or r["tracks"] or r["vias"])
        self.assertFalse(r["report"]["opens"])


if __name__=="__main__":
    unittest.main()
