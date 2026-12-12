import unittest
from pathlib import Path
from unittest.mock import patch

from geometry import curves
from rail import geometry, labels, seconds, validate_interchanges


class RailTest(unittest.TestCase):
    def test_mismatched_interchange_needs_review(self):
        with self.assertRaisesRegex(ValueError, "Tampines"):
            validate_interchanges(
                {"Tampines": {"codes": ["EW2", "DT32"]}},
                {"interchanges": {}, "walk": {}},
            )

    def test_printed_names_keep_their_breaks_and_words(self):
        stations = {
            "Dhoby Ghaut": {"x": 10, "y": 10},
            "Woodlands": {"x": 30, "y": 10},
            "Woodlands North": {"x": 40, "y": 4},
        }
        labels(
            [
                ("Dhoby", 7, 13, 2, 5),
                ("Ghaut", 7, 12, 5, 8),
                ("Woodlands", 34, 42, 0, 3),
                ("North", 42.5, 46, 0, 3),
                ("Woodlands", 20, 28, 9, 12),
            ],
            stations,
        )
        self.assertEqual(
            stations["Dhoby Ghaut"]["label"],
            {"text": "Dhoby\nGhaut", "box": [-3, -8, 3, -2], "align": "l"},
        )
        self.assertEqual(stations["Dhoby Ghaut"]["side"], "t")
        self.assertEqual(stations["Woodlands"]["label"]["box"], [-10, -1, -2, 2])
        self.assertEqual(stations["Woodlands North"]["label"]["text"], "Woodlands North")

    def test_coast_holds_the_network(self):
        from geometry import land

        coast = land(Path(__file__).parent.parent / "SM_EN_(Ver130726)_CCL6.pdf")
        island = max(coast["land"], key=len)
        xs = [p[0] for p in island]
        ys = [p[1] for p in island]
        # The island spans the network; Sentosa sits offshore; the river cuts into the island.
        self.assertLess(min(xs), 20)
        self.assertGreater(max(xs), 385)
        self.assertEqual(len(coast["land"]), 2)
        self.assertEqual(len(coast["water"]), 1)

    def test_after_midnight(self):
        self.assertEqual(seconds("28:57:21"), 86400 + seconds("04:57:21"))

    def test_pdf_scale_and_badge_matching(self):
        with patch(
            "rail.subprocess.check_output",
            return_value=b"""
        <doc><page height="810.936">
        <word xMin="20" xMax="24" yMin="80" yMax="84">CC</word>
        <word xMin="24.6" xMax="28" yMin="80" yMax="84">30</word>
        <word xMin="10" xMax="12" yMin="70" yMax="74">CG</word>
        <word xMin="20" xMax="24" yMin="780" yMax="784">CG</word>
        </page></doc>""",
        ):
            self.assertEqual(
                geometry("fixture.pdf")[0], {"CC30": [12, 41], "CG": [5.5, 36]}
            )

    def test_track_order_is_independent_of_trip_direction(self):
        with patch(
            "geometry.subprocess.check_output",
            return_value=b"""
        <svg viewBox="0 0 405 405.468"><path stroke-width="1.058" stroke="rgb(0%, 100%, 0%)"
        d="M 0 0 C 0 5 5 10 10 10" transform="matrix(1,0,0,1,0,0)"/></svg>""",
        ):
            result = curves(
                "fixture.pdf",
                {"EW": ["Line", "00FF00"]},
                [{"line": "EW", "codes": ["EW2", "EW1"]}],
                {"EW1": [0, 0], "EW2": [10, 10]},
            )
            points = result["EW1|EW2"]
            self.assertLess(points[0][0], points[-1][0])
            self.assertGreater(points[1][1], points[1][0])
