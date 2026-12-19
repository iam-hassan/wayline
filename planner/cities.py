"""Population-ordered US prefix search with a live fallback for unlisted places."""

import json
import re
import unicodedata
from functools import cache
from pathlib import Path

from django.core.cache import cache as response_cache

from .provider import fetch

STATES = dict(
    item.split(":")
    for item in (
        "Alabama:AL|Alaska:AK|Arizona:AZ|Arkansas:AR|California:CA|Colorado:CO|Connecticut:CT|"
        "Delaware:DE|District of Columbia:DC|Florida:FL|Georgia:GA|Hawaii:HI|Idaho:ID|Illinois:IL|"
        "Indiana:IN|Iowa:IA|Kansas:KS|Kentucky:KY|Louisiana:LA|Maine:ME|Maryland:MD|"
        "Massachusetts:MA|Michigan:MI|Minnesota:MN|Mississippi:MS|Missouri:MO|Montana:MT|"
        "Nebraska:NE|Nevada:NV|New Hampshire:NH|New Jersey:NJ|New Mexico:NM|New York:NY|"
        "North Carolina:NC|North Dakota:ND|Ohio:OH|Oklahoma:OK|Oregon:OR|Pennsylvania:PA|"
        "Rhode Island:RI|South Carolina:SC|South Dakota:SD|Tennessee:TN|Texas:TX|Utah:UT|"
        "Vermont:VT|Virginia:VA|Washington:WA|West Virginia:WV|Wisconsin:WI|Wyoming:WY"
    ).split("|")
)
STATE_NAMES = {code: state for state, code in STATES.items()}
LIMIT = 7


def normalize(text):
    text = unicodedata.normalize("NFKD", text.casefold())
    text = re.sub(r"^st\.?\s+", "saint ", text)
    text = re.sub(r"^ft\.?\s+", "fort ", text)
    return "".join(c for c in text if c.isalnum())


@cache
def index():
    # Preserve the extract's population order within each initial.
    groups = {}
    path = Path(__file__).with_name("data") / "us-cities.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    for name, state, lat, lon, zone in data["cities"]:
        key = normalize(name)
        city = dict(name=f"{name}, {state}", state=STATE_NAMES[state], lat=lat, lon=lon, zone=zone)
        groups.setdefault(key[0], []).append((key, state, city))
    return groups, data["aliases"]


def regions(region):
    if region.upper() in STATE_NAMES:
        return {region.upper()}
    return {
        code
        for code, name in STATE_NAMES.items()
        if code.lower().startswith(region) or name.lower().startswith(region)
    }


def local_matches(key, states):
    groups, aliases = index()
    alias = aliases.get(key)
    initials = {key[0]}
    if alias:
        initials.add(alias[0].lower())
    exact, prefix = [], []
    for initial in initials:
        for name, state, city in groups.get(initial, []):
            if state not in states:
                continue
            if city["name"] == alias or name == key:
                exact.append(city)
            elif name.startswith(key) and len(prefix) < LIMIT:
                prefix.append(city)
    return (exact + prefix)[:LIMIT]


def lookup(city, states):
    cache_key = "geocode:" + city.casefold().replace(" ", "_")
    items = response_cache.get(cache_key)
    if items is None:
        data = fetch(
            "City search",
            "https://geocoding-api.open-meteo.com/v1/search",
            {"name": city, "countryCode": "US", "count": 50, "language": "en"},
        )
        items = data.get("results", [])
        response_cache.set(cache_key, items, 86400)
    matches = {}
    for item in items:
        state = item.get("admin1")
        code = STATES.get(state)
        if (
            code not in states
            or not item.get("timezone")
            or not item.get("feature_code", "").startswith("PPL")
        ):
            continue
        label = f"{item['name']}, {code}"
        matches.setdefault(
            label,
            dict(
                name=label,
                state=state,
                zone=item["timezone"],
                lat=item["latitude"],
                lon=item["longitude"],
            ),
        )
        if len(matches) == LIMIT:
            break
    return list(matches.values())


def search(query):
    city, comma, region = " ".join(query.split()).partition(",")
    city = city.strip()
    states = regions(region.strip().lower())
    key = normalize(city)
    if not key or not states:
        return []
    matches = local_matches(key, states)
    if not comma and not matches:
        # Also accept "Dallas TX", while preserving literal multi-word prefixes.
        name, _, code = city.rpartition(" ")
        if normalize(name) and code.upper() in STATE_NAMES:
            city, states = name, {code.upper()}
            key = normalize(city)
            matches = local_matches(key, states)
    if matches or len(key) < 3:
        return matches
    return lookup(city, states)
