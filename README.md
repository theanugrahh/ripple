# RIPPLE — Supply Chain Resilience & Recovery Simulator

Interactive, algorithm-driven supply chain digital twin. Simulates disruptions,
calculates cascading impact, finds critical dependencies, optimises recovery.

## Live demo
The frontend is deployed on Cloudflare Pages and available at
[goripple.pages.dev](https://goripple.pages.dev). The API is hosted on Render at
`https://ripple-api-y4so.onrender.com`.

The free API host sleeps after inactivity. On a cold start, click **Wake up the
server** on the welcome screen; the app then opens the login view or your app
session.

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

## Local setup
Requirements: Python 3.12, Node.js 20+, npm, and `uv` (or standard `venv`).

```bash
git clone https://github.com/theanugrahh/ripple.git
cd ripple
```

Backend:

```bash
uv venv .venv && uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python -m pytest -q
RIPPLE_ENV=development .venv/bin/uvicorn app.main:app --reload --port 8000
```

Without `uv`, use `python3.12 -m venv .venv` and `.venv/bin/pip install -r requirements.txt` instead. `RIPPLE_ENV=development` enables the fictional test profile.

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to `http://localhost:8000`.
Use **Use test profile** on the login screen. For a production build, run
`npm run build`.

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
- Frontend: Cloudflare Pages, live at [goripple.pages.dev](https://goripple.pages.dev).
- API: Render Free Web Service at `https://ripple-api-y4so.onrender.com` (sleeps after 15 min idle, ~1 min wake).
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
     uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="$PROXY_CIDRS"
     ```
     Set `PROXY_CIDRS` to your host's trusted proxy CIDRs; never `*`. If your
     host does not publish trusted proxy CIDRs, omit both proxy flags.
   - Environment variables:
     ```bash
      RIPPLE_ENV=production
      RIPPLE_DB='postgresql+psycopg://user:password@host:5432/ripple?sslmode=require'
      RIPPLE_ALLOWED_ORIGINS='https://goripple.pages.dev'
      RIPPLE_COOKIE_SAMESITE=lax
      RIPPLE_SECURE_COOKIE=1
      RIPPLE_PROXY_TOKEN='same-value-as-cloudflare-pages'
      ```


Auth uses one HTTP-only session cookie (Secure, HttpOnly, SameSite=Lax in the
hosted setup, 14-day expiry; logout deletes the current session). The browser
calls `/api/*` on the Pages origin and a Pages Function forwards those requests
to the API, so the session cookie stays first-party. Account and simulation
history are retained until deletion is requested; there is no self-service
delete endpoint.

3. Create a Cloudflare Pages project:
   - Root directory: repository root
   - Build command: `npm --prefix frontend run build`
   - Output directory: `frontend/dist`
   - Pages environment variables:
     ```bash
     API_ORIGIN=https://ripple-api-y4so.onrender.com
     RIPPLE_PROXY_TOKEN='same-value-as-render'
     ```
   - The checked-in Pages Function at `functions/api/[[path]].js`
     proxies `/api/*` to `API_ORIGIN`. It forwards only `cookie`, `content-type`,
     `accept`, and `origin`, plus the platform-asserted Cloudflare visitor IP
     authenticated with `RIPPLE_PROXY_TOKEN`.

`RIPPLE_ALLOWED_ORIGINS` must match the Pages domain exactly; preview URLs need
their own exact value. Set secrets in provider dashboards only; `API_ORIGIN` is
public by design, but `API_ORIGIN` must be a canonical HTTPS host with no path,
and `RIPPLE_PROXY_TOKEN` must be the same secret on both services.

CLI deploy:
```bash
npm --prefix frontend run build
npx wrangler pages deploy frontend/dist --project-name goripple --functions functions
```

`frontend/public/_headers` applies static security headers and CSP to static
assets; API responses receive security headers from the backend and are
forwarded by the Pages Function. `connect-src` is limited to the Pages origin
because `/api/*` is proxied by the checked-in Pages Function.
The fictional test profile is available when `RIPPLE_ENV=development` or when
`RIPPLE_ALLOW_TEST_PROFILE=1` is set, including in production. Leave the flag
unset in production unless a public demo login is intentional.

### Keep Render awake
Render Free sleeps after 15 minutes idle. The app opens with a welcome/wake
splash; clicking "Wake up the server" pings the API and then opens the login view
or the app. The button reads "Please wait" and the status message reads "Waking
Ripple servers…" while the request is active.

`.github/workflows/wake-up.yml` pings the unauthenticated `/api/health` endpoint
every 14 minutes and supports manual "Run workflow". It sends no credentials or
user data.

1. In GitHub, open repository Settings → Secrets and variables → Actions.
2. Add repository variable `RENDER_API_URL`, currently
   `https://ripple-api-y4so.onrender.com`.
3. No secret is required; the health endpoint returns only `{"status":"ok"}`.

This workflow is best for public repositories. Private repositories may consume
GitHub Actions minutes; use a free external HTTP monitor every 5 minutes instead
if minutes matter. Scheduled GitHub jobs can be delayed, so the wake button also
handles a cold start directly.

## CI
`.github/workflows/ci.yml` runs backend tests, frontend lint/build, and Playwright
E2E tests on push and pull requests.

## License
MIT — see [LICENSE](LICENSE).
