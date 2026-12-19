# HTTP API

All endpoints are same-origin and stateless. The examples assume Django is running on port 8000.

## GET /api/health

Returns `{"status":"ok"}` if Django is ready. This does not contact external services.

## GET /api/cities?q=Dallas%2C%20TX

Returns a `cities` array of up to seven US matches. Use the selected object's `name`, `zone`, `lat` and `lon` in a trip. Type a prefix such as `Da`, a full name, or an alias such as `NYC`. Narrow the results with a state, for example `Da, TX`, `Dallas TX`, `Dallas Texas` or `Dallas, Texas`. Exact city names and known aliases come first, then prefix matches in population order.

## POST /api/trips

Send JSON with `Content-Type: application/json`. This reproducible request uses the Chicago–Columbus example.

```json
{"demo": true, "interval": 25, "load": 32000}
```

For a live round trip through the API, run this example inside the project environment.

```python
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import httpx

with httpx.Client(base_url="http://127.0.0.1:8000/api/", timeout=60) as client:
    def city(name):
        result = client.get("cities", params={"q": name}).raise_for_status()
        return result.json()["cities"][0]

    origin = city("Dallas, TX")
    destination = city("Houston, TX")
    departure = datetime.now(ZoneInfo(origin["zone"])) + timedelta(hours=1)
    result = client.post("trips", json={
        "origin": origin,
        "destination": destination,
        "departure": departure.strftime("%Y-%m-%dT%H:%M"),
        "load": 42500,
        "interval": 25
    }).raise_for_status()
    for route in result.json()["routes"]:
        print(route["name"], route["recommended"], route["exposure"])
```

### Response fields

| Field | Meaning |
| --- | --- |
| `departure`, `generated` | UTC Unix timestamps in seconds |
| `routes` | Ranked options. At most one has `recommended: true` |
| `geometry` | Ordered latitude and longitude pairs |
| `elapsedSeconds` | Cumulative driving time at each vertex in `geometry`, in seconds |
| `miles`, `seconds` | Route totals |
| `peak`, `average`, `exposure` | Worst score, distance-weighted mean and miles per risk level from 0 to 4 |
| `points` | Origin, interval checkpoints and destination |
| `mile`, `elapsed` | Distance and seconds since departure |
| `wind`, `rain`, `snow`, `risk`, `loadAdjusted` | Arrival weather in mph and inches per hour, final score and whether weight increased it |
| `forecast` | 49 arrays of [wind, rain, snow, risk] from departure to hour 48 |

Validation errors return 400, unsupported media types 415 and provider failures 503. JSON error responses include a human-readable `error` field. See [calculation details](architecture.md) for time and threshold conventions.
