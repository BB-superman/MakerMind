"""Synthetic geometry only. No native EDA, project, or network access."""
from copy import deepcopy
import json
from pathlib import Path
import runpy
import subprocess
import sys
import unittest

from shapely import Point, Polygon, box, union_all

script = Path(__file__).with_name("plan-copper.py")
module = runpy.run_path(str(script))
plan = module["plan_copper"]
measure = module["measure"]


def pad(ref,x,y,layer,net="G"):
    return dict(ref=ref,pin=1,x=x,y=y,net=net,width=1,height=1,layer=layer)


def fill(result,layer):
    return union_all([Polygon(p["outer"],p["holes"]) for p in result["board"]["pours"] if p["layer"]==layer])


def codes(result):
    return {i["code"] for i in result["issues"]}


class PlannerTest(unittest.TestCase):
    def setUp(self):
        self.plane=dict(anchor="IN.1",layers=[1,2],minNeck=.3)
        self.rules=dict(layers=2,minEdge=.5,minClearance=.2,minDrill=.25,minAnnular=.12,
                        planes={"G":self.plane},referenceLayers={"1":["G",2],"2":["G",1]},
                        maxStitchDistance=2)
        self.board=dict(width=20,height=14,pads=[pad("IN",2,3,1),pad("OUT",17,11,2)],tracks=[],vias=[])

    def run_plan(self):
        return plan(self.board,self.rules)

    def test_signal_and_power_must_connect_before_any_plane_or_stitch(self):
        for net in ("SCL", "3V3"):
            with self.subTest(net=net):
                board=deepcopy(self.board)
                board["pads"].extend([pad("A",4,7,1,net),pad("B",14,7,1,net)])
                board["tracks"]=[dict(net=net,layer=1,width=.3,x1=4,y1=7,x2=10,y2=7)]
                r=plan(board,self.rules)
                self.assertEqual(r["deferredPlanes"],["G"])
                self.assertEqual(r["board"],board)
                self.assertEqual(r["measurements"]["stitches"],[])
                self.assertEqual([(i["net"],i["code"]) for i in r["issues"]],[(net,"open")])
                board["tracks"][0]["x2"]=14
                self.assertTrue(plan(board,self.rules)["board"]["pours"])

    def test_cli_real_polygons_and_single_anchor_stitch(self):
        raw=json.dumps(dict(board=self.board,rules=self.rules))
        out=subprocess.run([sys.executable,"-I","-X","utf8",str(script)],input=raw,encoding="utf8",
                           capture_output=True,check=True)
        r=json.loads(out.stdout)
        self.assertEqual(r["issues"],[])
        self.assertEqual(len(r["measurements"]["stitches"]),1)
        self.assertEqual(r["measurements"]["contacts"][0]["layers"],[1,2])
        self.assertFalse(r["measurements"]["productionEligible"])
        self.assertEqual(measure(r["board"],self.rules,"final")["issues"],[])
        v=r["board"]["vias"][0]
        for layer in [1,2]:
            shape=fill(r,layer)
            self.assertEqual(shape.bounds,(.5,.5,19.5,13.5))
            self.assertAlmostEqual(shape.distance(Point(v["x"],v["y"])),.15,places=4)

    def test_keepout_hole_and_pad_margins(self):
        self.rules["copperKeepouts"]=[dict(layers=[1],outer=list(box(4,4,7,6).exterior.coords))]
        self.rules["minHoleClearance"]=.4
        self.board["holes"]=[dict(x=10,y=9,drill=2)]
        self.board["pads"].append(pad("X",15,5,1,"N"))
        before=deepcopy(self.board)
        r=self.run_plan()
        self.assertEqual(r["issues"],[])
        self.assertEqual(self.board,before)
        self.assertGreaterEqual(fill(r,1).distance(box(4,4,7,6)),.2)
        self.assertTrue(fill(r,2).covers(Point(5,5)))
        for layer in [1,2]:
            self.assertGreaterEqual(fill(r,layer).distance(Point(10,9)),1.4)
        self.assertGreaterEqual(fill(r,1).distance(Point(15,5)),.7)

    def test_no_budget_and_missing_anchor_do_not_pass(self):
        self.rules["maxStitchVias"]=0
        r=self.run_plan()
        self.assertTrue({"open","island"} <= codes(r))
        self.plane["anchor"]="missing"
        self.assertIn("anchor",codes(self.run_plan()))

    def test_plated_pad_joins_and_unplated_cannot(self):
        self.board["pads"][0].update(drill=.4,plated=True)
        r=self.run_plan()
        self.assertEqual(r["issues"],[])
        self.assertEqual(r["board"]["vias"],[])
        self.board["pads"][0]["plated"]=False
        self.assertIn("copperInput",codes(self.run_plan()))

    def test_relief_and_clipped_spokes(self):
        self.plane["thermal"]=dict(pads=["IN.1"],width=.35,gap=.3,minSpokes=4)
        r=self.run_plan()
        self.assertEqual(r["issues"],[])
        self.assertEqual(r["measurements"]["thermal"][0]["count"],4)
        self.assertFalse(fill(r,1).covers(Point(2.6,3.3)))
        self.assertTrue(fill(r,1).covers(Point(2.6,3)))
        self.board["pads"][0]["x"]=1.1
        self.assertIn("thermalSpokes",codes(self.run_plan()))

    def test_misdeclared_shared_layer_and_occupied_input_are_rejected(self):
        self.rules["planes"]["P"]=dict(anchor="OUT.1",layers=[2],minNeck=.3)
        self.assertIn("copperInput",codes(self.run_plan()))
        del self.rules["planes"]["P"]
        self.board["pours"]=[dict(layer=1)]
        self.assertEqual(self.run_plan()["board"],self.board)
        self.assertIn("copperInput",codes(self.run_plan()))

    def test_signal_transition_uses_nearby_ground_barrel(self):
        self.board["pads"] += [pad("S",5,7,1,"N"),pad("T",15,7,2,"N")]
        self.board["tracks"]=[dict(net="N",x1=x,x2=10,y1=7,y2=7,width=.25,layer=l)
                              for x,l in [(5,1),(15,2)]]
        self.board["vias"]=[dict(net="N",x=10,y=7,diameter=.7,drill=.3)]
        r=self.run_plan()
        self.assertEqual(codes(r),{"referenceGap"})
        self.assertLessEqual(r["measurements"]["transitions"][0]["distance"],2)
        self.assertEqual(len(r["measurements"]["stitches"]),1)
        self.rules["maxStitchDistance"]=.3
        self.assertIn("transitionReturn",codes(self.run_plan()))
        del self.rules["referenceLayers"]
        self.assertIn("transitionUnknown",codes(self.run_plan()))
        self.board["tracks"].pop()
        self.assertIn("barrelContact",codes(self.run_plan()))

    def test_sliced_plane_keeps_unresolved_islands_visible(self):
        self.rules["copperKeepouts"]=[dict(layers=[1,2],outer=list(box(8,0,9,14).exterior.coords))]
        r=self.run_plan()
        self.assertTrue({"open","island"} <= codes(r))
        self.assertTrue(r["measurements"]["removedIslands"])

    def test_existing_drills_and_ring_limits_are_not_repaired_silently(self):
        self.board["vias"]=[dict(net="G",x=7,y=7,diameter=.4,drill=.2)]
        self.board["holes"]=[dict(x=7.4,y=7,drill=.25)]
        r=self.run_plan()
        self.assertTrue({"annular","drill","drillGap","holeCopper"} <= codes(r))
        self.assertEqual(r["board"]["vias"][0],self.board["vias"][0])

    def test_clipped_shoulder_is_not_a_thermal_contact(self):
        self.plane["thermal"]=dict(pads=["IN.1"],width=.4,gap=.3,minSpokes=4)
        self.board["pads"][0]["x"]=1.4
        r=self.run_plan()
        self.assertEqual(r["measurements"]["thermal"][0]["count"],3)
        self.assertIn("thermalSpokes",codes(r))

    def test_thin_neck_retained_for_review(self):
        self.rules["copperKeepouts"]=[dict(layers=[1],outer=list(z.exterior.coords))
                                      for z in (box(8,0,10,6.7),box(8,7.3,10,14))]
        self.assertIn("neck",codes(self.run_plan()))


if __name__=="__main__":
    unittest.main()
