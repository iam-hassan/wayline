"""Truck routing and distance-based interpolation of Valhalla maneuvers."""

import json
import math
import os
import re
import threading
import time
from bisect import bisect_left
from collections import Counter
from itertools import accumulate, pairwise
from pathlib import Path

import polyline
from django.core.cache import cache

from .provider import Unavailable, fetch

URL = os.getenv("VALHALLA_URL", "https://valhalla1.openstreetmap.de/route")
SAMPLE = Path(__file__).parent / "data" / "chicago-columbus.json"
_lock = threading.Lock()
_last_call = 0.0


def compact(trip):
    roads = Counter()
    legs = []
    for leg in trip["legs"]:
        moves = []
        for m in leg["maneuvers"]:
            if m["end_shape_index"] <= m["begin_shape_index"]:
                continue
            moves.append([m["end_shape_index"], m["length"], m["time"]])
            for name in m.get("street_names", []):
                match = re.match(r"^(I|US|[A-Z]{2})[ -]?(\d+[A-Z]?)\b", name)
                if match:
                    roads["-".join(match.groups())] += m["length"]
                    break
        legs.append([leg["shape"], moves])
    return {
        "legs": legs,
        "roads": [k for k, _ in roads.most_common(5)],
        "miles": trip["summary"]["length"],
        "seconds": round(trip["summary"]["time"]),
    }


def distance(a, b):
    dy, dx = a[0] - b[0], a[1] - b[1]
    return 69.1 * math.hypot(dy, dx * math.cos(math.radians((a[0] + b[0]) / 2)))


def interpolate(vertices, distances, times, mile):
    i = min(len(distances) - 1, max(1, bisect_left(distances, mile)))
    fraction = (mile - distances[i - 1]) / (distances[i] - distances[i - 1] or 1)
    lat, lon, seconds = [
        a + fraction * (b - a)
        for a, b in zip((*vertices[i - 1], times[i - 1]), (*vertices[i], times[i]), strict=True)
    ]
    return {"mile": mile, "lat": round(lat, 5), "lon": round(lon, 5), "elapsed": round(seconds)}


def sample(route, interval):
    vertices, distances, times = [], [0], [0]
    for encoded, moves in route["legs"]:
        shape = polyline.decode(encoded, precision=6)
        if not vertices:
            vertices.append(shape[0])
        start = 0
        for end, length, duration in moves:
            part = shape[start : end + 1]
            offsets = list(accumulate(distance(a, b) for a, b in pairwise(part)))
            d, t = distances[-1], times[-1]
            for pos, offset in zip(part[1:], offsets, strict=True):
                ratio = offset / offsets[-1] if offsets[-1] else 1
                vertices.append(pos)
                distances.append(d + length * ratio)
                times.append(t + duration * ratio)
            start = end
    # Normalize small rounding discrepancies in the API's maneuver totals.
    total = route["miles"]
    distances = [d * total / distances[-1] for d in distances]
    times = [t * route["seconds"] / times[-1] for t in times]
    stops = [*range(0, math.ceil(total), interval), total]
    points = [interpolate(vertices, distances, times, s) for s in stops]
    points[-1]["elapsed"] = route["seconds"]
    return {
        "miles": total,
        "seconds": route["seconds"],
        "points": points,
        "geometry": [[round(a, 5), round(b, 5)] for a, b in vertices],
        # Match the marker on the forecast timeline to the same clock as the ETAs.
        "elapsedSeconds": [round(t) for t in times],
    }


def request_routes(a, b, via=None):
    global _last_call
    locations = [{"lat": a[0], "lon": a[1]}, {"lat": b[0], "lon": b[1]}]
    if via:
        locations.insert(
            1,
            {
                "lat": via[0],
                "lon": via[1],
                "type": "through",
                "search_filter": {"min_road_class": "secondary"},
            },
        )
    query = {
        "locations": locations,
        "units": "miles",
        "costing": "truck",
        "alternates": 0 if via else 2,
        "shape_format": "polyline6",
    }
    with _lock:
        time.sleep(max(0, _last_call + 1.05 - time.monotonic()))
        _last_call = time.monotonic()
    data = fetch("Truck routing", URL, {"json": json.dumps(query, separators=(",", ":"))})
    return [compact(option["trip"]) for option in [data, *data.get("alternates", [])]]


def detours(a, b):
    # Offset perpendicular to the corridor in an approximate local projection.
    scale = math.cos(math.radians((a[0] + b[0]) / 2))
    dy, dx = b[0] - a[0], (b[1] - a[1]) * scale
    for fraction in [0.16, -0.16, 0.28, -0.28]:
        amount = fraction * min(1, 430 / max(1, distance(a, b)))
        yield ((a[0] + b[0]) / 2 + dx * amount, (a[1] + b[1]) / 2 - dy * amount / scale)


def signature(route):
    return {
        (round(y, 3), round(x, 3))
        for shape, _ in route["legs"]
        for y, x in polyline.decode(shape, precision=6)
    }


def alternatives(a, b):
    key = f"routes:{a}:{b}".replace(" ", "")
    if found := cache.get(key):
        return found
    found, seen = [], []
    for via in [None, *detours(a, b)]:
        try:
            routes = request_routes(a, b, via)
        except Unavailable:
            if not via:
                raise
            continue
        for route in routes:
            if route["miles"] < 0.1 or (found and route["miles"] > 1.65 * found[0]["miles"]):
                continue
            fingerprint = signature(route)
            if any(
                len(fingerprint & other) > 0.92 * min(len(fingerprint), len(other))
                for other in seen
            ):
                continue
            seen.append(fingerprint)
            found.append(route)
            if len(found) == 3:
                break
        if len(found) == 3:
            break
    if not found:
        raise Unavailable(
            "No truck route found. Choose cities farther apart on the same road network."
        )
    cache.set(key, found, 21600 if len(found) == 3 else 300)
    return found


def paths(origin, destination, interval, demo):
    if demo:
        routes = json.loads(SAMPLE.read_text())
    else:
        a, b = [(p["lat"], p["lon"]) for p in (origin, destination)]
        routes = alternatives(a, b)
    names, results = set(), []
    for i, raw in enumerate(routes):
        name = next((r for r in raw["roads"] if r not in names), None)
        names.add(name)
        results.append(
            {**sample(raw, interval), "id": i, "name": f"Via {name}" if name else f"Route {i + 1}"}
        )
    return results
