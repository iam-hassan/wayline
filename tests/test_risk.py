from django.test import SimpleTestCase

from planner.risk import classify, rank, summarize


class WeatherRules(SimpleTestCase):
    def test_wind_boundaries(self):
        for speed, expected in [
            (0, 0),
            (24.99, 0),
            (25, 1),
            (34.99, 1),
            (35, 2),
            (44.99, 2),
            (45, 3),
            (54.99, 3),
            (55, 4),
        ]:
            with self.subTest(speed=speed):
                self.assertEqual(classify(speed, 0, 0, 0), expected)

    def test_precipitation_boundaries(self):
        for value, expected in [
            (0.099, 0),
            (0.1, 1),
            (0.249, 1),
            (0.25, 2),
            (0.499, 2),
            (0.5, 3),
            (1, 3),
            (1.001, 4),
        ]:
            with self.subTest(rain=value):
                self.assertEqual(classify(0, value, 0, 0), expected)
        for value, expected in [
            (0.49, 0),
            (0.5, 1),
            (0.99, 1),
            (1, 2),
            (1.99, 2),
            (2, 3),
            (3, 3),
            (3.01, 4),
        ]:
            with self.subTest(snow=value):
                self.assertEqual(classify(0, 0, value, 0), expected)

    def test_strict_load_cutoffs(self):
        self.assertEqual(classify(45, 0, 0, 30000), 3)
        self.assertEqual(classify(45, 0, 0, 30001), 4)
        self.assertEqual(classify(35, 0, 0, 40000), 2)
        self.assertEqual(classify(35, 0, 0, 40001), 3)
        self.assertEqual(classify(44.9, 0, 0, 50000), 3)
        self.assertEqual(classify(55, 0, 0, 0), 4)

    def test_most_restrictive_condition_wins(self):
        self.assertEqual(classify(38, 0.3, 3.5, 41000), 4)
        self.assertEqual(classify(11, 0.45, 2, 0), 3)

    def test_missing_weather_never_becomes_low(self):
        for bad in [float("nan"), float("inf"), -1]:
            with self.assertRaises(ValueError):
                classify(bad, 0, 0, 0)


class Recommendation(SimpleTestCase):
    def test_partial_interval_and_endpoint(self):
        stats = summarize(
            [{"mile": 0, "risk": 0}, {"mile": 25, "risk": 2}, {"mile": 30, "risk": 4}]
        )
        self.assertEqual(stats["exposure"], [12.5, 0, 15, 0, 2.5])
        self.assertAlmostEqual(stats["average"], 40 / 30)
        self.assertEqual(stats["peak"], 4)

    def route(self, severe=0, high=0, avg=0, time=0, blocked=0):
        return dict(
            exposure=[0, 0, high, severe, blocked],
            average=avg,
            seconds=time,
            peak=4 if blocked else 3,
        )

    def test_lexicographic_sort(self):
        ordered = [
            self.route(time=200),
            self.route(time=300),
            self.route(avg=0.2),
            self.route(high=20),
            self.route(severe=0.5),
            self.route(blocked=0.1),
        ]
        self.assertEqual(rank(ordered[::-1]), ordered)
        self.assertEqual(
            [x["recommended"] for x in ordered], [True, False, False, False, False, False]
        )

    def test_all_blocked(self):
        self.assertFalse(
            any(x["recommended"] for x in rank([self.route(blocked=i) for i in (2, 1, 3)]))
        )
