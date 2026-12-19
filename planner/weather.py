"""Weather at ETA and at each hour of a common corridor timeline."""

import math
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from itertools import batched

from django.core.cache import cache

from .provider import Unavailable, fetch
from .risk import classify

URL = "https://api.open-meteo.com/v1/forecast"
FIELDS = ["wind_speed_10m", "rain", "showers", "snowfall"]
POOL = ThreadPoolExecutor(max_workers=3)


def simulated(lat, lon, hours):
    """Moving rain and snow bands for the reproducible Chicago example only."""

    def cell(x, y, width, height):
        return math.exp(-(((lon - x) / width) ** 2) - ((lat - y) / height) ** 2)

    north = cell(-85.8 + 1.25 * math.sin(hours / 6), 41.78 - 0.46 * math.sin(hours / 4), 1, 0.41)
    south = cell(-86.6 + 0.9 * math.sin(hours / 4), 39.94 + 0.40 * math.sin(hours / 5), 0.92, 0.56)
    front = cell(-82.7 - 2.4 * math.sin(hours / 9), 40.9, 0.56, 0.65)
    # A snow band crosses the south end of Lake Michigan after departure.
    # The northern storm also transitions from rain to snow on its colder side.
    lake = cell(-87.62 + 0.5 * hours, 41.58, 0.85, 0.37)
    snow_fraction = min(1, max(0, (lat - 41.32) / 0.35))
    rain = 0.52 * north * (1 - snow_fraction) + 0.34 * south + 0.14 * front
    snow = 1.85 * north * snow_fraction + 0.75 * lake
    return (
        round(10 + 39 * north + 27 * south + 17 * front, 1),
        round(rain, 3),
        round(snow, 2),
    )


def hourly(series, timestamp):
    # Wind is instantaneous. Precipitation at 10:00 covers 09:00–10:00.
    t = (timestamp - series["time"][0]) / 3600
    lo, hi = math.floor(t), math.ceil(t)
    if lo < 0 or hi >= len(series["time"]):
        raise Unavailable("This trip exceeds forecast coverage. Try an earlier departure.")
    wind = series[FIELDS[0]]
    return (
        round(wind[lo] + (wind[hi] - wind[lo]) * (t - lo), 3),
        round(series["rain"][hi] + series["showers"][hi], 4),
        series["snowfall"][hi],
    )


def forecast_batch(batch, start, end):
    query = {
        "latitude": ",".join(str(p[0]) for p in batch),
        "longitude": ",".join(str(p[1]) for p in batch),
        "hourly": ",".join(FIELDS),
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "timeformat": "unixtime",
        "start_date": start,
        "end_date": end,
    }
    data = fetch("Weather service", URL, query)
    if isinstance(data, dict):
        data = [data]
    if len(data) != len(batch):
        raise Unavailable("Forecast missing at one or more checkpoints. Please retry.")
    return {pos: item["hourly"] for pos, item in zip(batch, data, strict=True)}


def forecasts(coords, start, end):
    def key(pos):
        return f"weather:{pos[0]}:{pos[1]}:{start}:{end}"

    result = {pos: cache.get(key(pos)) for pos in coords}
    missing = [pos for pos, value in result.items() if value is None]
    jobs = [
        POOL.submit(forecast_batch, batch, start, end)
        for batch in batched(missing, 60, strict=False)
    ]
    for job in jobs:
        result.update(job.result())
    for pos in missing:
        cache.set(key(pos), result[pos], 900)
    return result


def fill_weather(routes, departure, load, demo):
    def coords(p):
        return p["lat"], p["lon"]

    points = [p for r in routes for p in r["points"]]
    if not demo:
        end = departure + max(48 * 3600, max(p["elapsed"] for p in points)) + 3600
        days = [datetime.fromtimestamp(t, UTC).date().isoformat() for t in (departure, end)]
        data = forecasts(set(map(coords, points)), *days)
    for point in points:

        def at(seconds, point=point):
            if demo:
                weather = simulated(*coords(point), seconds / 3600)
            else:
                weather = hourly(data[coords(point)], departure + seconds)
            return [*weather, classify(*weather, load)]

        point["wind"], point["rain"], point["snow"], point["risk"] = at(point["elapsed"])
        point["loadAdjusted"] = point["risk"] > classify(
            point["wind"], point["rain"], point["snow"], 0
        )
        point["forecast"] = [at(hour * 3600) for hour in range(49)]
