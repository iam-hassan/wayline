# How a trip is calculated

The client sends two cities, departure in the origin’s local clock, a payload in pounds and a checkpoint interval. Django validates inputs, converts to UTC, computes the trip and returns one result that can be explored without additional weather calls. No user accounts or database are required.

## Request path

```mermaid
flowchart LR
    A[React] -->|city prefix| B[Django views]
    A -->|trip request| B
    B --> C[Trip service]
    B --> J[US city index]
    J -->|unlisted places| D[Open-Meteo geocoding]
    C --> E[Valhalla truck routes]
    E --> F[Distance sampling and ETA]
    F --> G[Open-Meteo hourly forecasts]
    G --> H[Risk and mileage]
    H --> I[Ranked routes]
    I --> A
```

### City suggestions

Opening the trip form loads the 1,000 most populous places in a separate browser asset. Django searches the full US directory, filtered by state when provided. Both lists use the same population ordering and aliases. The browser debounces requests for 150 ms, cancels outdated queries and caches the last 80 searches. Pasting an exact city and state label selects that result on blur. After an empty lookup, spelling suggestions from the browser directory require explicit selection. Unlisted queries with at least three characters can use Open-Meteo geocoding.

Run `python scripts/build_cities.py` to regenerate both indexes from the [GeoNames cities1000 extract](https://download.geonames.org/export/dump/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The script filters US places, excludes abandoned settlements, city sections and entries marked historical or duplicate, standardizes New York's label, and keeps the most populous record for each city and state.

### Routing and sampling

1. Request two alternatives with Valhalla's truck profile. If necessary, try a bounded sequence of perpendicular midpoint offsets with a through waypoint. Discard routes over 1.65 times the first route's distance and near-duplicates sharing over 92% of the smaller route's rounded vertex set. This is a heuristic. A limited road network can yield fewer than three options.
2. Decode each leg at polyline precision 6. Distribute maneuver time and distance across its vertices in proportion to local segment lengths. Normalize to the API totals and use binary search to interpolate position and elapsed time at each mile mark. Always include origin and destination.
3. Use UTC instants throughout. The form rejects nonexistent and ambiguous daylight-saving times. The overview, map and checkpoint list show arrival in the destination’s time zone. Intermediate checkpoints and the heatmap timeline use the origin clock for comparisons.

### Weather and scoring

Open-Meteo supplies mph and inches directly. Wind is linearly interpolated between hourly observations. The hourly accumulation ending at the next whole hour supplies rain plus showers and snowfall, using the precise hour if arrival is on the hour. We request enough data for both the 48-hour forecast and the latest ETA. Missing weather fails the request.

| Risk score | Wind (mph) | Rain (in/h) | Snow (in/h) |
|---|---:|---:|---:|
| 0 · Low | <25 | <0.10 | <0.5 |
| 1 · Moderate | [25, 35) | [0.10, 0.25) | [0.5, 1) |
| 2 · High | [35, 45) | [0.25, 0.50) | [1, 2) |
| 3 · Severe | [45, 55) | [0.50, 1] | [2, 3] |
| 4 · No Travel | ≥55 | >1 | >3 |

At shared precipitation boundaries, the higher risk wins. The final upper limits are inclusive at Severe. A load over 30,000 lb makes wind of at least 45 mph No Travel. A load over 40,000 lb makes 35–44.99 mph Severe. The worst condition applies.

Each interval contributes half its length to either endpoint. This accounts for a partial final interval and keeps the sum equal to route mileage. Average risk is the sum of score times miles divided by total miles. Any No Travel checkpoint disqualifies a route. Eligible routes sort lexicographically by severe miles, high miles, average risk and seconds. If every option is blocked the recommendation is withheld.

### Rendering and caching

- Route lines and ETA markers use Leaflet SVG paths. The projected truck position uses binary search over the same vertex times used for checkpoint ETAs. The risk strips use the same midpoint boundaries as the mileage calculation.
- The forecast layer blends two reusable canvases in a Mercator projection. Its spatial weights are computed once per trip and normalized to avoid overstating the risk of overlapping routes. Color between samples is illustrative.
- Checkpoint risk is fixed at arrival. The slider shows weather at a common instant across the corridor, from departure through hour 48. It doesn't shift the departure or recalculate the recommendation.
- Additional geocoding results cache for 24 hours, route sets for six hours (five minutes when incomplete), weather for 15 minutes. A warm process can reuse these values. Cold starts create fresh caches. Forecast requests use batches of up to 60 positions and at most three workers per process.
- Saved inputs live in browser local storage. There is no server-side trip history. External services receive city queries or coordinates needed for the request.

## Provider notes

The sample uses three compact [Valhalla](https://github.com/valhalla/valhalla) truck routes based on [OpenStreetMap](https://www.openstreetmap.org/copyright) data, including one via the Toledo area. The simulated weather includes a snow band moving east from Lake Michigan and a northern storm that transitions from rain to snow. These follow the same ETA, risk and heatmap calculations as live forecasts. Live weather comes from [Open-Meteo](https://open-meteo.com/en/docs) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The map uses [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/) with a standard OpenStreetMap fallback.

For production traffic use a dedicated routing provider, a contracted weather plan, shared caching and rate limiting. The public endpoints are for low-volume evaluation. Neither the generic truck profile nor the assessment rules check actual vehicle dimensions, gross axle limits, legal hours, closures or all road hazards.
