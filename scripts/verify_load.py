"""Run from the project root with python -m scripts.verify_load. No external requests."""

import os
from itertools import pairwise
from math import isclose

import django
from django.test import Client

from planner.risk import classify

LEVELS = ("Low", "Moderate", "High", "Severe", "No Travel")
LOADS = (0, 29999, 30000, 30001, 32000, 39999, 40000, 40001, 42500, 200000)
# Expected scores by load band: <=30,000, 30,001-40,000, >40,000.
CASES = [
    (24.99, 0, 0, (0, 0, 0)),
    (25, 0, 0, (1, 1, 1)),
    (34.99, 0, 0, (1, 1, 1)),
    (35, 0, 0, (2, 2, 3)),
    (38.5, 0, 1.54, (2, 2, 3)),
    (44.99, 0, 0, (2, 2, 3)),
    (45, 0, 0, (3, 4, 4)),
    (54.99, 0, 0, (3, 4, 4)),
    (55, 0, 0, (4, 4, 4)),
    (10, 0.099, 0, (0, 0, 0)),
    (10, 0.1, 0, (1, 1, 1)),
    (10, 0.25, 0, (2, 2, 2)),
    (10, 0.5, 0, (3, 3, 3)),
    (10, 1, 0, (3, 3, 3)),
    (35, 1.001, 0, (4, 4, 4)),
    (10, 0, 0.499, (0, 0, 0)),
    (10, 0, 0.5, (1, 1, 1)),
    (10, 0, 1, (2, 2, 2)),
    (10, 0, 2, (3, 3, 3)),
    (10, 0, 3, (3, 3, 3)),
    (35, 0, 3.001, (4, 4, 4)),
]


def reference(wind, rain, snow, load):
    # Independent decision table, including the strict upper precipitation cutoffs.
    if wind >= 55 or rain > 1 or snow > 3 or (load > 30000 and wind >= 45):
        return 4
    if wind >= 45 or rain >= 0.5 or snow >= 2 or (load > 40000 and wind >= 35):
        return 3
    if wind >= 35 or rain >= 0.25 or snow >= 1:
        return 2
    return int(wind >= 25 or rain >= 0.1 or snow >= 0.5)


def verify():
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "planner.settings")
    django.setup()
    client = Client()
    count = failures = 0

    def report(ok, details):
        nonlocal count, failures
        count += 1
        failures += int(not ok)
        print(f"{count:03} {'PASS' if ok else 'FAIL'} {details}")

    for wind, rain, snow, expected in CASES:
        for load in LOADS:
            want = expected[int(load > 30000) + int(load > 40000)]
            got = classify(wind, rain, snow, load)
            report(
                want == got,
                f"load={load} lb wind={wind} mph rain={rain} snow={snow} in/h expected={LEVELS[want]} actual={LEVELS[got]}",
            )

    for interval in (10, 25, 50):
        previous = {}
        for load in LOADS:
            response = client.post(
                "/api/trips",
                {"demo": True, "load": load, "interval": interval},
                content_type="application/json",
            )
            data = response.json()
            routes = data["routes"]
            checks = {}
            for route in routes:
                pts = route["points"]
                rows = [(p["wind"], p["rain"], p["snow"], p["risk"]) for p in pts]
                rows.extend(frame for p in pts for frame in p["forecast"])
                name = route["name"]
                weather = [row[:3] for row in rows]
                scores = [row[3] for row in rows]
                expected = [reference(*values, load) for values in weather]
                old_weather, old_scores = previous.get(name, (weather, scores))
                stable = weather == old_weather and all(
                    a <= b for a, b in zip(old_scores, scores, strict=True)
                )
                previous[name] = (weather, scores)
                miles = [0.0] * 5
                for i, (a, b) in enumerate(pairwise(pts)):
                    half = (b["mile"] - a["mile"]) / 2
                    miles[expected[i]] += half
                    miles[expected[i + 1]] += half
                avg = sum(k * m for k, m in enumerate(miles)) / route["miles"]
                peak = max(expected[: len(pts)])
                ok = (
                    stable
                    and scores == expected
                    and peak == route["peak"]
                    and all(
                        isclose(x, y, abs_tol=1e-5)
                        for x, y in zip(miles, route["exposure"], strict=True)
                    )
                    and isclose(avg, route["average"], abs_tol=1e-7)
                    and all(len(p["forecast"]) == 49 for p in pts)
                )
                checks[name] = ((miles[3], miles[2], avg, route["seconds"]), ok, peak)
            winner = min(checks, key=lambda name: checks[name][0])
            for route in routes:
                name = route["name"]
                (severe, high, avg, _), ok, peak = checks[name]
                ok = (
                    ok
                    and (name == winner) == route["recommended"]
                    and winner == routes[0]["name"]
                    and len(checks) == 3
                    and data["load"] == load
                    and data["interval"] == interval
                    and data["demo"]
                )
                report(
                    ok,
                    f"{name} load={load} lb spacing={interval} mi expected/actual peak={LEVELS[peak]}/{LEVELS[route['peak']]} Severe mi={severe:g}/{route['exposure'][3]:g} High mi={high:g}/{route['exposure'][2]:g} avg={avg:.7f}/{route['average']:.7f} winner={winner}/{routes[0]['name']}",
                )
    print(f"{count - failures}/{count} passed, {failures} failed")
    return int(failures > 0)


if __name__ == "__main__":
    raise SystemExit(verify())
