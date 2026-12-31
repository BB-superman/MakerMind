import runpy
import unittest
from pathlib import Path
from shapely import Point, box, union_all
module=runpy.run_path(str(Path(__file__).with_name("return-corridor.py")))
window, inspect=module["window"],module["inspect"]


class LocalReturn(unittest.TestCase):
    def test_only_remote_bridge_and_narrow_neck(self):
        disk=Point(0,0).buffer(3)
        for width in (0,.1,.5):
            plane=union_all([box(-3,-4,-.25,4),box(.25,-4,3,4),
                             box(-1,3.2,1,4),box(-1,-width/2,1,width/2)])
            core,reason=window(plane,disk,Point(-1,0),.3)
            self.assertIsNone(reason)
            self.assertEqual(core.covers(Point(1,0)),width>.3)

    def run_check(self,second=None,anchored=True):
        rules=dict(layers=2,referenceLayers={"1":["G",2],"2":["G",1]},
                   planes={"G":dict(layers=[1,2],minNeck=.2)},minClearance=.2,maxStitchDistance=3)
        board=dict(vias=[dict(x=5,y=5,diameter=.6,net="S",drill=.25),
                         dict(x=5,y=6.5,diameter=.8,net="G",drill=.3)],
                   tracks=[dict(net="S",x1=5,y1=5,x2=x,y2=5,width=.2,layer=l) for l,x in [(1,1),(2,9)]])
        copper=[dict(kind="pour",net="G",layers=[l],shape=second if l==2 and second is not None
                     else box(0,0,10,10)) for l in (1,2)]
        return next(inspect(board,rules,copper,{"via-1"} if anchored else set()))

    def test_shared_barrel_requires_both_annuli_and_anchor(self):
        self.assertEqual(self.run_check()["common"],["via-1"])
        self.assertFalse(self.run_check(anchored=False)["common"])
        self.assertFalse(self.run_check(box(0,0,10,6.55))["common"])
        self.assertIn("interrupted_entry_strip",self.run_check(box(0,0,10,10).difference(box(3,4,3.2,6)))["review"])

    def test_rotated_slot_cut(self):
        drill=runpy.run_path(str(Path(__file__).with_name("measure-copper.py")))["drill_shape"]
        tool=drill(dict(x=5,y=5,drill=.5,drillHeight=2,angle=90))
        self.assertEqual(tool.bounds,(4,4.75,6,5.25))


if __name__=="__main__":
    unittest.main()
