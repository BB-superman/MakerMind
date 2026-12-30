import unittest
import runpy
from pathlib import Path

module = runpy.run_path(str(Path(__file__).with_name("copper-check.py")))
repair = module["repair"]
check = module["check"]


def pad(name, net, x, y):
    return dict(id=name, net=net, x_mm=x, y_mm=y, width_mm=1, height_mm=1,
                angle_deg=0, pad_shape="RECT", pad_type="SMD", layer_id=1)


class CopperRepair(unittest.TestCase):
    def test_bridge(self):
        board = dict(pads=[pad("A", "3V3", 1, 1), pad("B", "3V3", 1, 8)], lines=[], vias=[])
        fix = repair(board)
        self.assertEqual(len(fix["tracks"]), 1)
        self.assertFalse(fix["attempts"][0]["after"]["opens"])
        self.assertEqual(board["lines"], [])

    def test_blocked_three_times(self):
        board = dict(pads=[pad("A", "SDA", 1, 1), pad("B", "SDA", 9, 1),
                           pad("C", "SDA", 9, 2), pad("D", "SDA", 9, 3),
                           pad("E", "SDA", 9, 4), dict(pad("G", "GND", 5, 3),height_mm=10)],
                     lines=[], vias=[])
        fix = repair(board)
        self.assertEqual(len(fix["attempts"]), 3)
        self.assertTrue(all("G" in a["blocked"] for a in fix["attempts"]))
        self.assertEqual(fix["tracks"], [])

    def test_bounded_search(self):
        board = dict(bounds_mm=[0, 0, 10, 6], lines=[], vias=[],
                     pads=[pad("A", "SDA", 1, 3), pad("B", "SDA", 9, 3),
                           pad("C", "GND", 5, 3)])
        result = repair(board)
        last = result["attempts"][-1]
        self.assertEqual(last["strategy"], "astar")
        self.assertFalse(last["after"]["opens"])
        self.assertFalse(last["after"]["shorts"])
        self.assertTrue(result["tracks"])
        board["pads"][2]["height_mm"] = 6
        result = repair(board)
        self.assertFalse(result["tracks"])
        self.assertLessEqual(len(result["attempts"]), 3)

    def test_blank_board_all_or_nothing(self):
        board = dict(bounds_mm=[0, 0, 10, 6], lines=[], vias=[],
                     pads=[pad("A", "SDA", 1, 3), pad("B", "SDA", 3, 3),
                           pad("C", "SDA", 9, 3), pad("D", "GND", 5, 3)])
        route = module["route_all"](board)
        self.assertTrue(route["complete"])
        self.assertEqual(len(route["tracks"]), 2)
        board["pads"][-1]["height_mm"] = 6
        top = module["route_all"](board, allow_vias=False)
        self.assertFalse(top["complete"])
        self.assertFalse(top["tracks"])
        dual = module["route_all"](board)
        self.assertTrue(dual["complete"])
        self.assertEqual(len(dual["vias"]), 2)
        self.assertEqual({t["layer"] for t in dual["tracks"]}, {1,2})
        replay = module["apply_copper"](board, dual["tracks"], dual["vias"])
        self.assertFalse(check(replay)["opens"])
        replay["vias"].pop()
        self.assertIn("SDA", check(replay)["opens"])
        board["pads"][-1]["pad_type"] = "TH"
        failed = module["route_all"](board)
        self.assertEqual(failed["vias"], [])
        self.assertFalse(failed["complete"])
        self.assertTrue(failed["report"]["opens"])
        self.assertGreater(failed["report"]["tracks"], 0)
        self.assertEqual(failed["tracks"], [])
        self.assertEqual(board["lines"], [])

    def test_short(self):
        board = dict(pads=[pad("A", "3V3", 1, 1), pad("B", "GND", 1, 1)], lines=[], vias=[])
        self.assertTrue(check(board)["shorts"])
        self.assertEqual(repair(board)["stopped"], "short")


if __name__ == "__main__":
    unittest.main()
