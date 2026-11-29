# RIPPLE — Supply Chain Resilience & Recovery Simulator

Interactive, algorithm-driven supply chain digital twin. Simulates disruptions,
calculates cascading impact, finds critical dependencies, optimises recovery.

## Stack
- Backend: Python + FastAPI + Pydantic + SQLAlchemy (SQLite locally, Postgres in production)
- Frontend: React + TypeScript + Vite + Tailwind CSS + React Flow + Recharts
- Algorithms (hand-written, no external solver): Dinic max-flow, min-cost
  max-flow (successive shortest augmenting path, Bellman-Ford residuals),
  capacity-constrained flow, leave-one-out criticality.
- Testing: pytest. Local cost ₹0. No Celery/Redis/Kafka/ERP/ML.

## Layout
```
engine/     core engine: network.py flow.py engine.py disruption.py recovery.py
app/        FastAPI: main.py schemas.py db.py
tests/      pytest (TDD)
frontend/   React + TS app
```

## Run backend
```bash
uv venv .venv && uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python -m pytest -q                       # tests
RIPPLE_ENV=development .venv/bin/uvicorn app.main:app --reload --port 8000 # API on :8000; enables the fictional test profile
```

## Run frontend
```bash
cd frontend && npm install && npm run dev   # :5173, proxies /api -> :8000
npm run build                                # typecheck + production build
```

## API (FastAPI)
- `GET  /api/health` — unauthenticated health check for uptime monitoring
- `GET  /api/network/demo` — synthetic 16-node electronics network (requires a session; unauthenticated requests return 401)
- `GET  /api/network/metrics` — baseline `FlowAnalysis`
- `POST /api/simulations/run` — disruption → normal/disrupted/recovered + comparison + propagation; persisted
- `POST /api/recovery/plan` — strategy `maximum_fulfilment|lowest_cost|balanced` (+ `priority`, `priority_penalty`)
- `POST /api/criticality/analyse` — ranked `Impact(v)=(F0-F(v))/F0*100`
- `GET  /api/simulations/history`, `GET /api/simulations/{id}`, `GET /api/simulations/{id}/export` (CSV)

Disruptions: `supplier_shutdown`, `factory_breakdown`, `route_blockage`,
`demand_surge`, `partial`; severity 0–100%. Non-destructive; original network untouched.

## Core engine
`analyse_network()` builds a node-splitting flow graph, caps supplier/factory/
warehouse/route capacity, runs min-cost max-flow; shortage ≠ mere reachability.
Recovery re-optimises the disrupted copy; `recovered_quantity` is computed vs
disrupted. Criticality removes each supplier/plant/route once and re-runs.

## Frontend sections
Overview · Network · Simulate · Recovery · Insights. Click node → panel;
Simulate Disruption; Find Best Recovery Plan; Normal/Disrupted/Recovered chart;
recovered routes green / disrupted red; export CSV.

## Deploy (recommended free stack)
- Frontend: Cloudflare Pages (100 projects/account, 500 builds/mo).
- API: Render Free Web Service (sleeps after 15 min idle, ~1 min wake).
- DB: Neon Free Postgres (100 projects, 1 GB/project, 100 CU-hours/project/mo).

Hosting and automation providers process only the data needed to run, test, and
keep the service available. CI uses temporary local test databases and the
keep-alive check carries no user data.

1. Create a Neon Postgres project; use its pooled connection string as `RIPPLE_DB`.
2. Create a Render Web Service from this repo:
   - Runtime: Python 3
   - Build command: `pip install -r requirements.txt`
   - Start command:
     ```bash
     : "${PROXY_CIDRS:?set to your platform proxy CIDRs; never use '*'}"
     uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips="$PROXY_CIDRS"
     ```
     If your host does not publish trusted proxy CIDRs, omit both proxy flags.
   - Environment variables:
     ```bash
     RIPPLE_ENV=production
     RIPPLE_DB='postgresql+psycopg://user:password@host:5432/ripple?sslmode=require'
     RIPPLE_ALLOWED_ORIGINS='https://your-app.pages.dev'
     RIPPLE_COOKIE_SAMESITE=none
     RIPPLE_SECURE_COOKIE=1
     ```

Auth uses one HTTP-only session cookie (Secure and SameSite=None in the hosted
cross-site setup, 14-day expiry; logout deletes the current session). Account
and simulation history are retained until deletion is requested; there is no
self-service delete endpoint.

3. Create a Cloudflare Pages project:
   - Build command: `npm --prefix frontend run build`
   - Output directory: `frontend/dist`
   - Build environment variable: `VITE_API_URL=https://your-api.onrender.com`

`RIPPLE_ALLOWED_ORIGINS` must match the Pages domain exactly. Set secrets in
provider dashboards only; `VITE_API_URL` is public by design.

CLI deploy:
```bash
npm --prefix frontend run build
npx wrangler pages deploy frontend/dist --project-name ripple-frontend
```

`frontend/public/_headers` applies static security headers and CSP on Pages.
Narrow `connect-src` to your API origin before launch if it is known.
The fictional test profile is available when `RIPPLE_ENV=development` or when
`RIPPLE_ALLOW_TEST_PROFILE=1` is set, including in production. Leave the flag
unset in production unless a public demo login is intentional.

### Keep Render awake
Render Free sleeps after 15 minutes idle. The app shows a warning that the first
request can take about 1 minute to wake the server.

`.github/workflows/wake-up.yml` pings the unauthenticated `/api/health` endpoint
every 14 minutes and supports manual "Run workflow". It sends no credentials or
user data.

1. In GitHub, open repository Settings → Secrets and variables → Actions.
2. Add repository variable `RENDER_API_URL`, for example
   `https://your-api.onrender.com`.
3. No secret is required; the health endpoint returns only `{"status":"ok"}`.

This workflow is best for public repositories. Private repositories may consume
GitHub Actions minutes; use a free external HTTP monitor every 5 minutes instead
if minutes matter. Scheduled GitHub jobs can be delayed, so keep the UI warning.

## CI
`.github/workflows/ci.yml` runs backend tests, frontend lint/build, and Playwright
E2E tests on push and pull requests.

## License
MIT — see [LICENSE](LICENSE).
