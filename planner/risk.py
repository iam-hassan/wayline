"""Spotter assessment rules. Scores are ordered from Low (0) to No Travel (4)."""

from bisect import bisect_right
from itertools import pairwise
from math import isfinite

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = range(5)


def classify(wind, rain, snow, load):
    if not all(isfinite(x) and x >= 0 for x in (wind, rain, snow, load)):
        raise ValueError("Weather and payload must be finite and non-negative.")
    if wind >= 55 or rain > 1 or snow > 3 or (wind >= 45 and load > 30000):
        return NO_TRAVEL
    if wind >= 35 and load > 40000:
        return SEVERE
    return max(
        bisect_right((25, 35, 45), wind),
        bisect_right((0.10, 0.25, 0.50), rain),
        bisect_right((0.5, 1, 2), snow),
    )


def summarize(points):
    # Each checkpoint represents the stretch nearest it. Split at midpoints,
    # so a short last interval and the destination both contribute fairly.
    miles = [0.0] * 5
    for a, b in pairwise(points):
        half = (b["mile"] - a["mile"]) / 2
        miles[a["risk"]] += half
        miles[b["risk"]] += half
    return {
        "exposure": [round(m, 5) for m in miles],
        "average": round(sum(i * m for i, m in enumerate(miles)) / sum(miles), 7),
        "peak": max(p["risk"] for p in points),
    }


def rank(routes):
    def priority(r):
        m = r["exposure"]
        return (
            r["peak"] == NO_TRAVEL,
            m[NO_TRAVEL],
            m[SEVERE],
            m[HIGH],
            r["average"],
            r["seconds"],
        )

    routes.sort(key=priority)
    for i, route in enumerate(routes):
        route["recommended"] = i == 0 and route["peak"] != NO_TRAVEL
    return routes
