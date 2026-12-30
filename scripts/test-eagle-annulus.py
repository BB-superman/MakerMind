"""Geometry regression for plated through-hole extensions. No source boards required."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "local-data/whole-eagle/scripts"))
from eagle_annulus import plated_extension

PAD = dict(kind="pad", id="J.1", net="GND", layers=[1,2], shape="circle",
           rotation=0, x=0, y=0, width=4, height=4)
HOLE = dict(kind="circle", net="GND", x=0, y=0, diameter=2, plated=True)
COPPER = dict(kind="polygon", net="GND", layers=[1],
              points=[[0,-0.3], [3,-0.3], [3,0.3], [0,0.3]])


class Annulus(unittest.TestCase):
    def accept(self, polygon=COPPER, hole=HOLE, pad=PAD):
        return plated_extension(pad, polygon, {"J.1:drill": hole})

    def test_single_side(self):
        self.assertTrue(self.accept())
        self.assertTrue(self.accept(dict(COPPER, layers=[2])))
        self.assertFalse(self.accept(dict(COPPER, layers=[1,2])))
        self.assertFalse(self.accept(dict(COPPER, layers=[15])))

    def test_drill_only_is_not_copper(self):
        self.assertFalse(self.accept(dict(COPPER, points=[[-.5,0],[.5,0],[0,.5]])))
        self.assertFalse(self.accept(dict(COPPER, points=[[2,0],[3,0],[3,1]])))
        self.assertFalse(self.accept(dict(COPPER, points=[[-3,-.3],[3,-.3],[3,.3],[-3,.3]])))

    def test_plating_and_net(self):
        self.assertFalse(self.accept(hole=dict(HOLE, plated=False)))
        self.assertFalse(self.accept(hole=dict(HOLE, diameter=4)))
        self.assertFalse(self.accept(hole=dict(HOLE, net="VCC")))
        self.assertFalse(self.accept(dict(COPPER, net="VCC")))
        self.assertFalse(self.accept(hole=None))


if __name__ == "__main__":
    unittest.main()
