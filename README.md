# Haulcast

Weather-aware truck routing. Enter a start, a destination, a departure time and the load weight, and Haulcast finds three truck routes, checks the forecast at the moment the truck reaches each checkpoint, rates the risk mile by mile and recommends the safest option.

- **Backend:** Django 6 + Django REST Framework, NumPy
- **Frontend:** React 19, TypeScript, MUI, MapLibre GL (via react-map-gl), TanStack Query
- **Data:** Valhalla (truck routing), OSRM (fallback outlines), Open-Meteo (hourly forecast, and place search when Photon is down), Photon (place search), OpenFreeMap (map tiles). None of them need an API key.

## Running locally

Requirements: Python 3.13 and Node 22.

```bash
cd backend
python3.13 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
DJANGO_DEBUG=1 .venv/bin/python manage.py runserver
```

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to Django on port 8000.

Every setting is read from the environment; `.env.example` lists them with their defaults.

## How a trip is planned

1. **Routes.** Valhalla's `truck` costing is asked for the fastest route plus alternates, using a gross weight of 35,000 lb (empty tractor-trailer) plus the load. If fewer than three distinct routes come back, Haulcast builds detours through waypoints set out to either side of the route's midpoint, in two rings, and keeps any detour that takes at most 1.6× the fastest time. Two routes count as the same when at least 90% of each lies within 2 miles of the other.
2. **Long trips.** The public Valhalla server refuses trips longer than about 1,500 km. For those, OSRM provides outlines, which are cut into legs of up to 700 miles and re-routed as truck legs. Each relay point keeps the outline's heading so the truck doesn't get snapped to the opposite carriageway.
3. **Timing.** Every route keeps per-segment driving times. With hours of service on (the default), the schedule adds a 30-minute break after 8 hours of driving and a 10-hour rest after 11 hours. Checkpoint ETAs include those stops.
4. **Checkpoints.** Placed every 10, 25 or 50 miles, always including the start and the end. Each checkpoint stands for the miles halfway to its neighbours.
5. **Weather.** All checkpoints from all routes go out in one batch of Open-Meteo requests. Nearby points share a grid cell (the grid gets coarser until there are at most 400 lookups). Wind is interpolated between hours. Rain and snow are hourly totals, so each ETA reads the hour that contains it.
6. **Risk and ranking.** Each checkpoint is rated (rules below), the miles are added up per level, and routes are compared on:
   1. fewer No Travel miles
   2. fewer Severe miles
   3. fewer High miles
   4. lower average risk
   5. more of the trip inside the forecast window
   6. shorter total travel time

   The app shows which of these decided the recommendation.

7. **Corridor heatmap.** A grid of up to 240 points within 30 miles of the routes is fetched hourly from the departure hour to 48 hours later. On the map, the slider blends neighbouring hours inside a MapLibre paint expression. Scrubbing only changes a paint property: no data is re-uploaded and nothing is re-requested.

## Risk rules

| Level     | Wind (mph) | Rain (in/h) | Snow (in/h) |
| --------- | ---------- | ----------- | ----------- |
| Low       | < 25       | < 0.10      | < 0.5       |
| Moderate  | 25–34      | 0.10–0.24   | 0.5–0.9     |
| High      | 35–44      | 0.25–0.49   | 1.0–1.9     |
| Severe    | 45–54      | 0.50–1.00   | 2.0–3.0     |
| No Travel | 55+        | > 1.00      | > 3.0       |

Load rules apply to wind only:

- 55 mph or more is No Travel for any load.
- 45–54 mph with more than 30,000 lb is No Travel.
- 35–44 mph with more than 40,000 lb is Severe.

A checkpoint takes the worst of its three levels. The brief's ranges meet at shared values (0.25, 1.0, 2.0 and so on). Each shared value goes to the higher band, except where the brief writes "greater than" for the top band: rain at exactly 1.00 in/h is Severe, and above 1.00 is No Travel. Wind is the sustained 10 m speed. Gusts are shown but not rated. Rain includes showers.

## Edge cases handled

- The same place twice, a departure in the past (15 minutes of slack) or more than 14 days out, a negative load or one over 120,000 lb, or an unsupported checkpoint spacing: rejected with a field-level message, in the form and by the API.
- No road connection (an ocean crossing, an island): `422 no_route`. Routes whose ends land more than 15 miles from the requested points are rejected, so a provider's far-off snap can't pass as a route.
- Truck routing down: the app falls back to OSRM car routing and says so on screen. Both providers down: `502`.
- Fewer than three real alternatives: the app shows what exists and explains why.
- Checkpoints past the 16-day forecast are shown as "No forecast". Their miles are counted separately, never as Low.
- Every route rated No Travel, a ferry on the route, or a gross weight over 80,000 lb (needs a permit): a notice is shown.
- Very short trips still get a start and an end checkpoint. Very long trips get relayed legs, and the drawn geometry is simplified to at most 2,500 points.
- Forecasts and geocoding results are cached. Planning requests are throttled (20 per minute by default). A planned trip is kept for 3 hours so its heatmap can be loaded; after that the API returns `404 trip_expired`.

## API

| Method | Path                      | Purpose                                |
| ------ | ------------------------- | -------------------------------------- |
| GET    | `/api/health`             | Health check                           |
| GET    | `/api/places?q=`          | Place search                           |
| POST   | `/api/trips`              | Plan a trip                            |
| GET    | `/api/trips/<id>/heatmap` | Hourly corridor grid for the next 48 h |

`POST /api/trips` body:

```json
{
  "origin": { "label": "Chicago, Illinois, US", "lat": 41.8756, "lon": -87.6244 },
  "destination": { "label": "Denver, Colorado, US", "lat": 39.7392, "lon": -104.9849 },
  "departure_at": "2026-12-08T14:00:00Z",
  "load_weight_lb": 38000,
  "checkpoint_interval_miles": 25,
  "hours_of_service": true
}
```

## Project layout

```
backend/
  config/                 settings, urls, wsgi
  trips/
    planning/             pure domain logic: geometry, timing, hours of service,
                          risk rules, checkpoints, ranking, corridor grid
    services/             HTTP clients for routing, weather and geocoding
    trip_planner.py       puts a trip together from the pieces above
    presenters.py         shapes results for the API
    serializers.py        request validation
    views.py, urls.py
    tests/
frontend/
  src/
    api/                  typed client and queries
    components/           form, route list, details, map, forecast scrubber
    lib/                  formatting, timeline, heatmap expressions, validation
    theme/                light and dark themes
```

## Tests and formatting

```bash
cd backend && .venv/bin/pytest
cd backend && .venv/bin/ruff check . && .venv/bin/black --check .
cd frontend && npm test && npm run typecheck
npx prettier --check .
```

## Deploying

The `Dockerfile` builds the frontend and serves it from Django with WhiteNoise, so the app and the API share one origin. `render.yaml` deploys it to Render as a single web service: create a Blueprint from the repo. To run the image elsewhere:

```bash
docker build -t haulcast .
docker run -p 8000:8000 -e DJANGO_SECRET_KEY=something-long -e DJANGO_ALLOWED_HOSTS=localhost haulcast
```
