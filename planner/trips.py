"""Validate trip inputs and coordinate the planning pipeline."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from .provider import Unavailable
from .risk import rank, summarize
from .routing import distance, paths
from .weather import fill_weather

CHICAGO = {"name": "Chicago, IL", "lat": 41.8781, "lon": -87.6298, "zone": "America/Chicago"}
COLUMBUS = {"name": "Columbus, OH", "lat": 39.9612, "lon": -82.9988, "zone": "America/New_York"}


class InvalidTrip(Exception):
    pass


def city(value):
    try:
        name = value["name"].strip()
        lat, lon = float(value["lat"]), float(value["lon"])
        zone = ZoneInfo(value["zone"]).key
        if name and len(name) <= 100 and 18 <= lat <= 72 and -180 <= lon <= -65:
            return {"name": name, "lat": lat, "lon": lon, "zone": zone}
    except (TypeError, ValueError, KeyError, AttributeError, ZoneInfoNotFoundError, OverflowError):
        pass
    raise InvalidTrip("Select a US city from the search results.")


def parse_departure(value, zone, now):
    try:
        local = datetime.strptime(value, "%Y-%m-%dT%H:%M").replace(tzinfo=ZoneInfo(zone))
        timestamp = int(local.timestamp())
        if datetime.fromtimestamp(timestamp, local.tzinfo) != local:
            raise InvalidTrip("That local time is skipped by daylight saving. Pick another hour.")
        if local.utcoffset() != local.replace(fold=1).utcoffset():
            raise InvalidTrip("That hour occurs twice due to daylight saving. Pick another hour.")
    except (ValueError, TypeError, OSError, OverflowError):
        raise InvalidTrip("Enter a valid date and time.") from None
    if not now - 900 <= timestamp <= now + 5 * 86400:
        raise InvalidTrip("Choose a departure between now and five days from now.")
    return timestamp


def plan(payload):
    now = int(datetime.now(UTC).timestamp())
    if not isinstance(payload, dict):
        raise InvalidTrip("Expected a JSON object.")
    demo = payload.get("demo") is True
    load = payload.get("load")
    interval = payload.get("interval")
    if type(load) is not int or not 0 <= load <= 200000:
        raise InvalidTrip("Enter a whole load weight from 0 to 200,000 lb.")
    if type(interval) is not int or interval not in (10, 25, 50):
        raise InvalidTrip("Choose a checkpoint interval of 10, 25 or 50 miles.")
    if demo:
        origin, destination = CHICAGO, COLUMBUS
        departure = (now // 3600 + 1) * 3600
    else:
        origin, destination = city(payload.get("origin")), city(payload.get("destination"))
        if distance((origin["lat"], origin["lon"]), (destination["lat"], destination["lon"])) < 1:
            raise InvalidTrip("Choose two different cities at least one mile apart.")
        departure = parse_departure(payload.get("departure"), origin["zone"], now)
    try:
        routes = paths(origin, destination, interval, demo)
        fill_weather(routes, departure, load, demo)
        for route in routes:
            route.update(summarize(route["points"]))
    except (KeyError, TypeError, IndexError, ValueError, ZeroDivisionError) as exc:
        raise Unavailable(
            "Incomplete route or weather data. Please retry or change cities."
        ) from exc
    return {
        "origin": origin,
        "destination": destination,
        "departure": departure,
        "load": load,
        "interval": interval,
        "demo": demo,
        "generated": now,
        "routes": rank(routes),
    }
