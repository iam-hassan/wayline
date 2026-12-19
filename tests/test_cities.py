from unittest.mock import patch

from django.test import SimpleTestCase

from planner.provider import Unavailable


class CitySearch(SimpleTestCase):
    def cities(self, query):
        return self.client.get("/api/cities", {"q": query}).json()["cities"]

    @patch("planner.cities.fetch", side_effect=AssertionError("unexpected provider call"))
    def test_prefix_ranking_without_network(self, _fetch):
        for query, expected in [
            ("D", "Dallas, TX"),
            ("Da", "Dallas, TX"),
            (" dal ", "Dallas, TX"),
            ("HO", "Houston, TX"),
            ("Ch", "Chicago, IL"),
            ("New Y", "New York, NY"),
            ("NYC", "New York, NY"),
            ("New York City, NY", "New York, NY"),
            ("LA", "Los Angeles, CA"),
            ("st l", "St. Louis, MO"),
            ("ft. worth", "Fort Worth, TX"),
            ("San José", "San Jose, CA"),
            ("portland me", "Portland, ME"),
            ("DALLAS, texas", "Dallas, TX"),
            ("Ft", "Fort Worth, TX"),
            ("Dallas Texas", "Dallas, TX"),
            ("Dallas, TX, USA", "Dallas, TX"),
            ("Charleston West Virginia", "Charleston, WV"),
            ("Los Angeles California", "Los Angeles, CA"),
            ("NY City", "New York, NY"),
            ("Washington D.C.", "Washington, DC"),
        ]:
            with self.subTest(query=query):
                rows = self.cities(query)
                self.assertEqual(rows[0]["name"], expected)
                self.assertLessEqual(len(rows), 7)
                self.assertEqual(len({c["name"] for c in rows}), len(rows))
        self.assertEqual([c["name"] for c in self.cities("Redford")], ["Redford, MI"])
        self.assertEqual(self.cities("Da")[0]["zone"], "America/Chicago")

    @patch("planner.cities.fetch", side_effect=AssertionError("unexpected provider call"))
    def test_state_filter_and_empty_queries(self, _fetch):
        for query in ["", "  ", ",TX", "Da, invalid", "x" * 91]:
            self.assertEqual(self.cities(query), [])
        for query, state in [("Da, TX", "TX"), ("O, NE", "NE"), ("Co, Ohi", "OH")]:
            matches = self.cities(query)
            self.assertTrue(matches)
            self.assertTrue(all(c["name"].endswith(", " + state) for c in matches))

    @patch("planner.cities.fetch")
    def test_unlisted_place_and_state_filter(self, fetch):
        place = {
            "name": "Example Village",
            "admin1": "Ohio",
            "feature_code": "PPL",
            "latitude": 40.1,
            "longitude": -82.4,
            "timezone": "America/New_York",
        }
        fetch.return_value = {"results": [place, place, {**place, "feature_code": "ADM1"}]}
        self.assertEqual(
            [c["name"] for c in self.cities("Example Village, OH")], ["Example Village, OH"]
        )
        self.assertEqual(self.cities("Example Village, TX"), [])
        fetch.assert_called_once()

    @patch("planner.cities.fetch", side_effect=Unavailable("City search unavailable."))
    def test_failure_is_not_reported_as_no_matches(self, _fetch):
        response = self.client.get("/api/cities", {"q": "unlistedplace"})
        self.assertEqual(response.status_code, 503)
