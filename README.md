# Wayline

[![Checks](https://github.com/iam-hassan/wayline/actions/workflows/checks.yml/badge.svg)](https://github.com/iam-hassan/wayline/actions/workflows/checks.yml)

**[Open the planner](https://wayline-truck.vercel.app)** · [How routing and risk work](docs/architecture.md) · [API examples](docs/api.md)

Wayline compares US truck routes using the weather expected **when the truck reaches each checkpoint**. It ranks the options for a given load and shows the trade-off in driving time and miles of exposure.

![Three truck routes between Chicago and Columbus with checkpoint risks and the corridor forecast](docs/planner.png)

## Try it

- The opening trip uses real truck routes and simulated weather. Select **View details** under US-30 to see why an extra nine minutes avoids 50 high-risk miles compared with I-70.
- Select **Mile 50** in the US-30 checkpoint list. Wind and rain are Low, but 0.86 inches of snow per hour raises the risk to Moderate.
- Select an orange segment on the I-70 card to inspect the arrival forecast at that mile. With the keyboard, focus the strip and press Enter to jump to the first checkpoint with the highest risk.
- Press play to follow the truck's projected position. The heatmap shows one instant across all routes and continues through hour 48. Checkpoint colors stay fixed at each ETA.
- Choose **Edit trip**, enter 42,500 lb and select **Explore sample trip with simulated weather**. At mile 125 on I-90, wind stays at 38.5 mph while risk changes from High to Severe. **Switch to live routes and weather** requests a different forecast and may return different roads.
- For a live forecast, choose **New trip**. Select two US cities, set departure in the origin's time zone, enter a payload and choose 10, 25 or 50 miles. **Compare routes** calls the live providers.

## Run locally

Use Python 3.13 and Node.js 24. The default configuration needs no API keys or database. The US city index works locally. Live trips, additional geocoding and base map tiles need network access.

```sh
git clone https://github.com/iam-hassan/wayline.git
cd wayline
python -m venv .venv
```

Activate the environment with `.venv\Scripts\Activate.ps1` on Windows or `source .venv/bin/activate` on macOS or Linux. From the repository root run

```sh
python -m pip install -r requirements.txt
npm ci --prefix frontend
npm run build --prefix frontend
python manage.py runserver --nostatic
```

Open [localhost:8000](http://localhost:8000). For hot reload, keep Django running and run `npm run dev --prefix frontend` in a second terminal. Open [localhost:5173](http://localhost:5173). Vite forwards requests under `/api` to Django.

## Tests

```sh
python manage.py test tests
python -m scripts.verify_load
python -m pip install ruff==0.17.8
ruff check planner tests api manage.py
ruff format --check planner tests api manage.py
cd frontend
npm run check
npx playwright install chromium
npm test
```

`python -m scripts.verify_load` prints expected and actual figures for 210 threshold cases and 90 sample route checks. It compares arrival and hourly risks with the weather held fixed as the weight rises.

Playwright starts both development servers automatically when run from the active virtual environment. Browser tests cover route selection, heatmap playback, checkpoint navigation, forms, provider failures, mobile layout, saved trips and an axe accessibility scan. CI also builds the production client on each push and pull request.

## Code map

| Path | Responsibility |
| --- | --- |
| [planner/cities.py](planner/cities.py) | City prefixes, state filters, common aliases and geocoding fallback |
| [planner/trips.py](planner/trips.py) | Input validation, time zones and trip orchestration |
| [planner/routing.py](planner/routing.py) | Truck alternatives, geometry and distance-based ETA sampling |
| [planner/weather.py](planner/weather.py) | Hourly forecast batches, cache and sample conditions |
| [planner/risk.py](planner/risk.py) | Pure risk rules, exposure and ranking |
| [frontend/src](frontend/src) | Typed React forms, comparison, local saves and details |
| [frontend/src/map](frontend/src/map) | Leaflet interaction, cartography and the forecast raster |
| [tests](tests) and [frontend/tests](frontend/tests) | Django and browser checks |

## Deployment

The checked-in [Vercel configuration](vercel.json) serves Vite assets from the CDN and routes API requests to the [Django WSGI handler](api/index.py). Import the repository root on Vercel using the **Other** framework preset. For custom domains, set `ALLOWED_HOSTS` to a comma-separated list of hostnames. Set `VALHALLA_URL` to point to a dedicated truck routing endpoint if needed.

## Scope and data

This is a trip comparison tool. It uses a generic truck profile and driving time without rest stops or live traffic. Payload affects weather risk. It does not establish legal vehicle clearance. The forecast window starts at departure, which can be up to five days ahead. Public services can rate-limit requests or return fewer than three distinct roads. Wayline reports incomplete coverage and never substitutes simulated conditions for a live request.

Routes use [Valhalla](https://valhalla.openstreetmap.de/) and [OpenStreetMap](https://www.openstreetmap.org/copyright). Map tiles come from [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/). The US city directory is adapted from [GeoNames](https://www.geonames.org/export/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Live forecasts and additional geocoding use [Open-Meteo](https://open-meteo.com/). See the [technical notes](docs/architecture.md) for assumptions, fallback behavior and provider limits.
