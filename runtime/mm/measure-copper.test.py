import runpy
from pathlib import Path
import unittest
measure=runpy.run_path(str(Path(__file__).with_name("measure-copper.py")))["measure"]

def rect(layer,x1,y1,x2,y2):
    return dict(net="G",layer=layer,filled=True,outer=[[x1,y1],[x2,y1],[x2,y2],[x1,y2]])

class CopperTest(unittest.TestCase):
    def setUp(self):
        self.rules=dict(layers=2,minClearance=.2,planes={"G":dict(anchor="IN.1",layers=[1,2],minNeck=.3)})
        self.board=dict(width=10,height=10,tracks=[],pads=[
            dict(ref=ref,pin=1,net="G",x=x,y=5,width=.8,height=.8,layer=layer)
            for ref,x,layer in [("IN",1,1),("OUT",9,2)]],
            vias=[dict(x=5,y=5,net="G",diameter=.8,drill=.4)],
            pours=[rect(i,.5,.5,9.5,9.5) for i in [1,2]])

    def codes(self,stage="postPour"):
        return {i["code"] for i in measure(self.board,self.rules,stage)["issues"]}

    def test_incomplete_evidence(self):
        self.rules["referenceLayers"]={"1":["G",1]}
        self.assertIn("referenceUnknown",self.codes())
        del self.rules["referenceLayers"]
        self.board["vias"][0]["drill"]=.8
        with self.assertRaises(ValueError):
            self.codes()
        self.board["vias"]=[]
        del self.rules["planes"]["G"]["minNeck"]
        with self.assertRaises(KeyError):
            self.codes()

    def test_library_spacing_only_between_disjoint_pads(self):
        self.board["pads"].append(dict(ref="IN",pin=2,net="S",x=1.9,y=5,width=.8,height=.8,layer=1))
        self.assertIn("clearance",self.codes("prePour"))
        self.rules["libraryPadPairs"]=[dict(source="native",ref="IN",ids=["IN.1","IN.2"],gapMil=3.937)]
        self.assertNotIn("clearance",self.codes("prePour"))
        self.board["pads"][-1]["x"]=1.7
        self.assertIn("short",self.codes("prePour"))
        self.board["pads"][-1]["x"]=1.9
        self.board["tracks"]=[dict(x1=1.55,x2=2,y1=5,y2=5,net="S",width=.1,layer=1)]
        self.assertIn("clearance",self.codes("prePour"))

    def test_minimum_copper_spacing(self):
        self.board["pours"][0]["holes"]=[[[1.5,1.5],[3,1.5],[3,3],[1.5,3]]]
        self.board["pads"].append(dict(ref="X",pin=1,x=2,y=2,net="S",width=.6,height=.6,layer=1))
        self.assertEqual(self.codes(),set())
        self.board["pads"][-1]["x"]=1.999
        self.assertIn("clearance",self.codes())
        self.board["pads"][-1]["x"]=1.8
        self.assertIn("short",self.codes())

    def test_contact(self):
        self.assertEqual(self.codes(),set())
        result=measure(self.board,self.rules,"final")
        self.assertAlmostEqual(result["coverage"][0]["area"],81-.04*3.14159,places=4)
        self.assertEqual(len(result["groups"]["G"]),1)

    def test_two_polygons_are_not_connectivity(self):
        self.board["vias"]=[]
        self.assertEqual(self.codes("prePour"),set())
        self.assertEqual(self.codes(),{"open","island"})
        self.rules["planes"]={}
        self.assertIn("open",self.codes("prePour"))

    def test_missing_fill(self):
        self.board["pours"].pop()
        self.assertIn("missingFill",self.codes())
        self.board["pours"][0]["filled"]=False
        with self.assertRaises(ValueError):
            self.codes()

    def test_neck(self):
        for width in [.29,.30,.31]:
            self.board["pours"][0]["outer"]=[[.5,.5],[2,.5],[2,4],[3,4],[3,.5],[9,.5],[9,9],[3,9],[3,4+width],[2,4+width],[2,9],[.5,9]]
            self.assertEqual("neck" in self.codes(),width<.30)

    def test_wrong_anchor_and_float(self):
        self.rules["planes"]["G"]["anchor"]="J2.B1A12"
        self.assertIn("anchor",self.codes())
        self.board["pours"].append(rect(2,.01,.01,.4,.4))
        self.assertIn("island",self.codes())

    def test_copper_exclusions(self):
        self.rules["minEdge"]=.5
        self.assertEqual(self.codes(),set())
        self.rules["minEdge"]=.501
        self.assertIn("pourEdge",self.codes())
        self.rules["copperKeepouts"]=[dict(layers=[2],outer=[[3,3],[4,3],[4,4],[3,4]])]
        self.assertIn("keepout",self.codes())
        self.board["tracks"]=[dict(net="X",layer=1,x1=1,y1=8,x2=3,y2=8,width=.2)]
        self.assertIn("extraNet",self.codes())

    def test_short_and_reference_gap(self):
        self.rules["referenceLayers"]={"1":["G",2]}
        self.board["pads"] += [dict(ref="X",pin=x,x=x,y=2,net="S",width=.2,height=.2,layer=1) for x in (2,4)]
        self.board["tracks"]=[dict(net="S",x1=2,x2=4,y1=2,y2=2,layer=1,width=.2)]
        self.assertIn("short",self.codes())
        self.board["pours"][0]["holes"]=[[[1,1],[4.6,1],[4.6,3],[1,3]]]
        self.assertEqual(self.codes(),set())
        self.board["pours"][1]["holes"]=[[[3,2.05],[4,2.05],[4,3],[3,3]]]
        self.assertIn("referenceGap",self.codes())
        self.assertEqual(measure(self.board,self.rules,"final")["reference"][0]["missingLength"],0)

if __name__=="__main__":
    unittest.main()
