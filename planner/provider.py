import httpx
from django.core.cache import cache


class Unavailable(Exception):
    """An upstream dependency failed or returned incomplete data."""


CLIENT = httpx.Client(
    timeout=10,
    headers={
        "User-Agent": "Wayline/1.0 (github.com/iam-hassan/wayline)",
        "X-Client-Id": "github.com/iam-hassan/wayline",
    },
)


def fetch(service, url, params):
    try:
        response = CLIENT.get(url, params=params)
        if response.status_code == 429:
            raise Unavailable(f"{service} has reached its request limit. Try again later.")
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise Unavailable(
            f"{service} is unavailable for this request. Try again or adjust your trip."
        ) from exc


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


def search(query):
    city, _, region = query.partition(",")
    region = region.strip().lower()
    key = "city:" + city.strip().lower().replace(" ", "_")
    matches = cache.get(key)
    if matches is None:
        data = fetch(
            "City search",
            "https://geocoding-api.open-meteo.com/v1/search",
            {
                "name": city.strip(),
                "countryCode": "US",
                "count": 50,
                "language": "en",
            },
        )
        matches = []
        for item in data.get("results", []):
            state = item.get("admin1")
            if (
                not state
                or not item.get("timezone")
                or not item.get("feature_code", "").startswith("PPL")
            ):
                continue
            label = f"{item['name']}, {STATES.get(state, state)}"
            if any(x["name"] == label for x in matches):
                continue
            matches.append(
                {
                    "name": label,
                    "state": state,
                    "zone": item["timezone"],
                    "lat": item["latitude"],
                    "lon": item["longitude"],
                }
            )
        cache.set(key, matches, 86400)
    regional = [
        m
        for m in matches
        if m["state"].lower().startswith(region)
        or m["name"].split(", ")[-1].lower().startswith(region)
    ]
    # Prefer literal city names. Geocoding also resolves aliases such as
    # "New York City" to the official name "New York".
    literal = [m for m in regional if city.strip().casefold() in m["name"].split(",")[0].casefold()]
    return (literal or regional)[:7]
