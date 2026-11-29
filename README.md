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

## CI
`.github/workflows/ci.yml` runs backend tests, frontend lint/build, and Playwright
E2E tests on push and pull requests.

## License
MIT — see [LICENSE](LICENSE).
