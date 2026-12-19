from datetime import UTC, datetime
from unittest.mock import patch

import polyline
from django.test import SimpleTestCase

from planner.provider import Unavailable
from planner.routing import sample
from planner.trips import CHICAGO, COLUMBUS, InvalidTrip, parse_departure
from planner.weather import hourly


class Sampling(SimpleTestCase):
    def test_eta_uses_each_maneuver_time(self):
        shape = polyline.encode([(40, -85), (40, -84), (40, -83)], precision=6)
        result = sample(
            dict(legs=[[shape, [[1, 50, 3600], [2, 50, 7200]]]], miles=100, seconds=10800), 25
        )
        self.assertEqual([p["elapsed"] for p in result["points"]], [0, 1800, 3600, 7200, 10800])
        self.assertEqual(result["points"][3]["lon"], -83.5)
        self.assertEqual(result["elapsedSeconds"], [0, 3600, 10800])

    def test_hourly_weather_semantics(self):
        data = dict(
            time=[0, 3600],
            wind_speed_10m=[10, 30],
            rain=[0, 0.1],
            showers=[0, 0.15],
            snowfall=[1, 0],
        )
        self.assertEqual(hourly(data, 900), (15, 0.25, 0))
        self.assertEqual(hourly(data, 3600), (30, 0.25, 0))
        with self.assertRaises(Unavailable):
            hourly(data, 3601)

    def test_dst_and_origin_clock(self):
        now = datetime(2026, 3, 8, tzinfo=UTC).timestamp()
        self.assertEqual(parse_departure("2026-03-08T03:00", CHICAGO["zone"], now), now + 8 * 3600)
        for local in ["2026-03-08T02:30", "2026-11-01T01:30"]:
            with self.assertRaisesRegex(InvalidTrip, "hour"):
                parse_departure(local, CHICAGO["zone"], now)


class TripAPI(SimpleTestCase):
    def post(self, **params):
        return self.client.post("/api/trips", params, content_type="application/json")

    @patch(
        "planner.provider.CLIENT.get", side_effect=AssertionError("sample attempted network access")
    )
    def test_demo_integrity(self, _get):
        for interval in (10, 25, 50):
            response = self.post(demo=True, load=32000, interval=interval)
            self.assertEqual(response.status_code, 200)
            routes = response.json()["routes"]
            self.assertEqual(len(routes), 3)
            self.assertTrue(routes[0]["recommended"])
            for r in routes:
                pts = r["points"]
                self.assertEqual(
                    [p["mile"] for p in pts[:-1]], list(range(0, int(r["miles"]) + 1, interval))
                )
                self.assertEqual(pts[-1]["mile"], r["miles"])
                self.assertEqual(pts[-1]["elapsed"], r["seconds"])
                times = r["elapsedSeconds"]
                self.assertEqual(len(times), len(r["geometry"]))
                self.assertEqual(times, sorted(times))
                self.assertEqual((times[0], times[-1]), (0, r["seconds"]))
                self.assertAlmostEqual(sum(r["exposure"]), r["miles"], places=4)
                self.assertTrue(all(len(p["forecast"]) == 49 for p in pts))

    def test_sample_snow_affects_arrival_and_forecast(self):
        routes = self.post(demo=True, load=32000, interval=25).json()["routes"]
        best, fastest, northern = routes
        self.assertEqual(best["name"], "Via US-30")
        self.assertEqual(fastest["exposure"][2] - best["exposure"][2], 50)
        # Wind and rain are both low at mile 50. Only snow raises the score.
        point = best["points"][2]
        self.assertLess(point["wind"], 25)
        self.assertLess(point["rain"], 0.1)
        self.assertEqual((point["snow"], point["risk"]), (0.86, 1))
        self.assertEqual(point["forecast"][1][2:], [0.86, 1])
        self.assertEqual(point["forecast"][6][2:], [0, 0])
        self.assertEqual(northern["points"][3]["risk"], 2)
        self.assertGreaterEqual(northern["points"][3]["snow"], 1)
        heavy = self.post(demo=True, load=42500, interval=25).json()["routes"]
        self.assertEqual(heavy[-1]["peak"], 3)

    def test_invalid_input(self):
        for payload in [
            dict(load=True, interval=25),
            dict(load=-1, interval=10),
            dict(load=1, interval=0),
            dict(load=10, interval=10, origin=CHICAGO, destination=CHICAGO),
            dict(load=5, interval=25, origin=CHICAGO, destination=COLUMBUS, departure="bad"),
        ]:
            self.assertEqual(self.post(**payload).status_code, 400)
        self.assertEqual(self.client.get("/api/trips").status_code, 405)

    @patch("planner.trips.paths", side_effect=Unavailable("Upstream error"))
    def test_provider_failure(self, _paths):
        response = self.post(demo=True, load=0, interval=25)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["error"], "Upstream error")
