"""Ripple FastAPI app."""
from __future__ import annotations

import csv
import io
import json
import logging
import os
import secrets
import time
import uuid
from collections import deque
from contextlib import asynccontextmanager
from dataclasses import asdict
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from app import db as dbm
from app.auth import COOKIE
from app.schemas import CompareRequest, CriticalityRequest, LoginRequest, ProfileUpdate, RecoveryRequest, RegisterRequest, SimulationRunRequest
from engine.compare import compare_scenarios
from engine.disruption import Disruption, apply_disruption, simulate
from engine.engine import FlowAnalysis, analyse_network
from engine.network import Network, synthetic_demo_network
from engine.recovery import recover, criticality

DB_URL = os.environ.get("RIPPLE_DB", "sqlite:///./ripple.db")


def _db_kwargs(url: str) -> dict:
    parsed = make_url(url)
    if parsed.get_backend_name() == "sqlite":
        return {"check_same_thread": False}
    return {}


_engine = create_engine(DB_URL, connect_args=_db_kwargs(DB_URL), pool_pre_ping=True)
SessionLocal = sessionmaker(bind=_engine, autoflush=False, autocommit=False)


@asynccontextmanager
async def _lifespan(_: FastAPI):
    _init_db()
    yield


app = FastAPI(
    title="Ripple — Supply Chain Resilience & Recovery Simulator",
    version="0.1.0",
    lifespan=_lifespan,
)


def _friendly_validation_message(field: str) -> str:
    if field == "email":
        return "Enter a valid email address, like name@example.com."
    if field == "password":
        return "Check your password and try again."
    if field in {"accept_terms", "accept_privacy", "accept_data"}:
        return "Please accept all required notices."
    return "Please check your details and try again."


@app.exception_handler(RequestValidationError)
async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    first = errors[0] if errors else {}
    location = first.get("loc") or ("body", "request")
    field = str(location[-1])
    return JSONResponse(
        status_code=422,
        content={
            "detail": {
                "code": "validation_error",
                "message": _friendly_validation_message(field),
                "field": field,
            }
        },
    )


_RATE_LIMIT = int(os.environ.get("RIPPLE_RATE_LIMIT", "120"))
_RATE_WINDOW = 60.0
_RATE_BUCKET_LIMIT = 10_000
_RATE_BUCKETS: dict[str, deque[float]] = {}
_UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
_SECURITY_HEADERS = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
}
_logger = logging.getLogger("ripple")
_DEMO = synthetic_demo_network()


def _rate_key(request: Request) -> str:
    proxy_token = os.environ.get("RIPPLE_PROXY_TOKEN")
    presented = request.headers.get("x-ripple-proxy-token", "")
    visitor_ip = request.headers.get("x-ripple-visitor-ip", "").strip()
    if proxy_token and proxy_token.isascii() and visitor_ip and presented.isascii() and secrets.compare_digest(presented, proxy_token):
        return f"ip:{visitor_ip}"
    host = request.client.host if request.client else "unknown"
    return f"ip:{host}"


def _secure_response(response: Response, request_id: str) -> Response:
    for name, value in _SECURITY_HEADERS.items():
        response.headers[name] = value
    response.headers["X-Request-ID"] = request_id
    return response


def _allowed_origins() -> list[str]:
    origins = {value.strip().rstrip("/") for value in os.environ.get("RIPPLE_ALLOWED_ORIGINS", "").split(",") if value.strip()}
    if os.environ.get("RIPPLE_ENV", "production").strip().lower() == "development":
        origins.update({"http://localhost:5173", "http://127.0.0.1:5173"})
        return sorted(origins)
    return sorted(origin for origin in origins if origin != "*" and origin.startswith("https://"))


def _origin_allowed(request: Request) -> bool:
    origin = request.headers.get("origin")
    if not origin:
        return True
    try:
        parsed = urlparse(origin)
        target = urlparse(str(request.url))
    except ValueError:
        return False
    if parsed.scheme and parsed.netloc and parsed.scheme == target.scheme and parsed.netloc == target.netloc:
        return True
    return origin.rstrip("/") in _allowed_origins()


def _require_user(session, request: Request):
    from app.auth import current_user
    user = current_user(session, request)
    if user is None:
        raise HTTPException(status_code=401, detail="not authenticated")
    return user


def _analysis_to_dict(a: FlowAnalysis) -> dict:
    return asdict(a)


def _net_to_dict(net: Network) -> dict:
    return {
        "id": net.id,
        "name": net.name,
        "nodes": [asdict(n) for n in net.nodes],
        "routes": [asdict(r) for r in net.routes],
    }


def _comparison(normal: FlowAnalysis, disrupted: FlowAnalysis, recovered: FlowAnalysis) -> list[dict]:
    def row(metric: str, attr: str) -> dict:
        return {
            "metric": metric,
            "normal": getattr(normal, attr),
            "disrupted": getattr(disrupted, attr),
            "recovered": getattr(recovered, attr),
        }

    return [
        row("fulfilment_rate", "fulfilment_rate"),
        row("fulfilled", "fulfilled"),
        row("unmet_demand", "unmet_demand"),
        row("total_cost", "total_cost"),
        row("active_routes", "active_routes"),
        row("available_supply", "available_supply"),
    ]


def _ensure_owner_columns() -> None:
    with _engine.begin() as conn:
        run_cols = {c["name"] for c in inspect(conn).get_columns("simulation_runs")}
        scenario_cols = {c["name"] for c in inspect(conn).get_columns("scenarios")}
        if "user_id" not in run_cols:
            conn.execute(text("ALTER TABLE simulation_runs ADD COLUMN user_id VARCHAR"))
        if "user_id" not in scenario_cols:
            conn.execute(text("ALTER TABLE scenarios ADD COLUMN user_id VARCHAR"))
    with SessionLocal() as s:
        users = s.scalars(select(dbm.UserRow)).all()
        if len(users) != 1:
            return
        for model in (dbm.ScenarioRow, dbm.SimulationRunRow):
            for row in s.scalars(select(model).where(model.user_id.is_(None))):
                row.user_id = users[0].id
        s.commit()


def _init_db() -> None:
    dbm.Base.metadata.create_all(_engine)
    _ensure_owner_columns()
    with SessionLocal() as s:
        if s.scalar(select(dbm.NetworkRow).where(dbm.NetworkRow.id == _DEMO.id)):
            return
        snap = _net_to_dict(_DEMO)
        s.add(dbm.NetworkRow(id=_DEMO.id, name=_DEMO.name, snapshot_json=json.dumps(snap)))
        for n in _DEMO.nodes:
            s.add(dbm.NodeRow(
                id=n.id, network_id=_DEMO.id, name=n.name, type=n.type,
                capacity=n.capacity, inventory=n.inventory, status=n.status, demand=n.demand,
            ))
        for r in _DEMO.routes:
            s.add(dbm.RouteRow(
                id=r.id, network_id=_DEMO.id, source=r.source, target=r.target,
                capacity=r.capacity, cost=r.cost, transit_time=r.transit_time, status=r.status,
            ))
        s.commit()


_init_db()  # also init when imported without lifespan (tests)


@app.middleware("http")
async def _require_auth(request: Request, call_next):
    request_id = uuid.uuid4().hex
    path = request.url.path
    if path.startswith("/api/"):
        now = time.monotonic()
        key = _rate_key(request)
        bucket = _RATE_BUCKETS.get(key)
        if bucket is None:
            if len(_RATE_BUCKETS) >= _RATE_BUCKET_LIMIT:
                _RATE_BUCKETS.pop(next(iter(_RATE_BUCKETS)))
            bucket = _RATE_BUCKETS[key] = deque()
        while bucket and now - bucket[0] >= _RATE_WINDOW:
            bucket.popleft()
        if len(bucket) >= _RATE_LIMIT:
            return _secure_response(JSONResponse(
                {"detail": "too many requests"}, status_code=429,
                headers={"Retry-After": str(int(_RATE_WINDOW))},
            ), request_id)
        bucket.append(now)
        cross_site_policy = os.environ.get("RIPPLE_COOKIE_SAMESITE", "lax").strip().lower() == "none"
        origin_ok = _origin_allowed(request) if request.headers.get("origin") else not cross_site_policy
        if request.method in _UNSAFE_METHODS and not origin_ok:
            return _secure_response(JSONResponse({"detail": "cross-site request rejected"}, status_code=403), request_id)
        if not path.startswith("/api/auth/") and path != "/api/health":
            from app.auth import current_user
            with SessionLocal() as s:
                if current_user(s, request) is None:
                    return _secure_response(JSONResponse({"detail": "not authenticated"}, status_code=401), request_id)
    try:
        response = await call_next(request)
    except Exception as exc:
        _logger.error("Unhandled API error request_id=%s method=%s path=%s type=%s", request_id, request.method, path, type(exc).__name__)
        response = JSONResponse({"detail": "internal server error"}, status_code=500)
    return _secure_response(response, request_id)


app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type"],
)


def _session():
    return SessionLocal()


@app.post("/api/auth/register")
def auth_register(req: RegisterRequest, response: Response) -> dict:
    if not (req.accept_terms and req.accept_privacy and req.accept_data):
        raise HTTPException(
            status_code=400,
            detail={"code": "consent_required", "message": "Please accept the terms, privacy notice, and data notice."},
        )
    from app.auth import create_user, public_user, start_session
    email = req.email.lower().strip()
    with _session() as s:
        if s.scalar(select(dbm.UserRow).where(dbm.UserRow.email == email)):
            raise HTTPException(
                status_code=409,
                detail={"code": "email_already_registered", "message": "You already have an account with this email. Log in instead."},
            )
        u = create_user(s, email, req.password, req.name, req.company, "user")
        start_session(s, response, u)
        return public_user(u)


@app.post("/api/auth/login")
def auth_login(req: LoginRequest, response: Response) -> dict:
    from app.auth import hash_password, public_user, start_session
    email = req.email.lower().strip()
    with _session() as s:
        u = s.scalar(select(dbm.UserRow).where(dbm.UserRow.email == email))
        ok = u is not None and secrets.compare_digest(u.password_hash, hash_password(req.password, u.salt if u else "0" * 32))
        if not ok:
            raise HTTPException(
                status_code=401,
                detail={"code": "invalid_credentials", "message": "That email or password is incorrect."},
            )
        start_session(s, response, u)
        return public_user(u)


@app.post("/api/auth/logout")
def auth_logout(request: Request, response: Response) -> dict:
    from app.auth import COOKIE
    token = request.cookies.get(COOKIE)
    with _session() as s:
        if token:
            import hashlib as _h
            row = s.get(dbm.SessionRow, _h.sha256(token.encode()).hexdigest())
            if row:
                s.delete(row)
                s.commit()
    response.delete_cookie(COOKIE)
    return {"ok": True}


@app.get("/api/auth/me")
def auth_me(request: Request) -> dict:
    from app.auth import current_user, public_user
    with _session() as s:
        u = current_user(s, request)
        if u is None:
            raise HTTPException(status_code=401, detail="not authenticated")
        return public_user(u)


@app.put("/api/auth/profile")
def auth_profile(req: ProfileUpdate, request: Request) -> dict:
    from app.auth import current_user, public_user
    with _session() as s:
        u = current_user(s, request)
        if u is None:
            raise HTTPException(status_code=401, detail="not authenticated")
        u.name = req.name
        u.company = req.company
        s.commit()
        s.refresh(u)
        return public_user(u)


@app.post("/api/auth/test-profile")
def auth_test_profile(response: Response) -> dict:
    from app.auth import TEST_EMAIL, create_user, hash_password, public_user, start_session
    if (os.environ.get("RIPPLE_ENV", "production").lower() != "development"
            and os.environ.get("RIPPLE_ALLOW_TEST_PROFILE", "0") != "1"):
        raise HTTPException(status_code=404, detail="not found")
    with _session() as s:
        u = s.scalar(select(dbm.UserRow).where(dbm.UserRow.email == TEST_EMAIL))
        if u is None:
            salt = secrets.token_hex(16)
            u = dbm.UserRow(
                id=uuid.uuid4().hex, email=TEST_EMAIL, name="Test User", company="Ripple", role="demo",
                password_hash=hash_password(secrets.token_urlsafe(16), salt), salt=salt,
            )
            s.add(u); s.commit(); s.refresh(u)
        else:
            u.name = u.name or "Test User"; u.role = "demo"; s.commit(); s.refresh(u)
        start_session(s, response, u)
        return public_user(u)


# ---- health ----
@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


# ---- network ----
@app.get("/api/network/demo")
def network_demo() -> dict:
    return _net_to_dict(_DEMO)


@app.get("/api/network/metrics")
def network_metrics() -> dict:
    return _analysis_to_dict(analyse_network(_DEMO))


# ---- simulations ----
@app.post("/api/simulations/run")
def simulations_run(req: SimulationRunRequest, request: Request) -> dict:
    d = Disruption(type=req.disruption.type, target_id=req.disruption.target_id, severity=req.disruption.severity)
    try:
        sc = simulate(_DEMO, d)
    except KeyError:
        raise HTTPException(status_code=400, detail="invalid disruption target") from None

    disrupted_net = apply_disruption(_DEMO, d)
    recovered = recover(disrupted_net, "maximum_fulfilment", disrupted=sc.disrupted).analysis
    recovered = recovered if recovered is not None else sc.disrupted
    comparison = _comparison(sc.normal, sc.disrupted, recovered)

    scenario_id = uuid.uuid4().hex
    run_id = uuid.uuid4().hex
    with SessionLocal() as s:
        user = _require_user(s, request)
        s.add(dbm.ScenarioRow(
            id=scenario_id, network_id=_DEMO.id, user_id=user.id, type=d.type,
            target_id=d.target_id, severity=d.severity,
        ))
        s.add(dbm.SimulationRunRow(
            id=run_id, scenario_id=scenario_id, user_id=user.id,
            normal_json=json.dumps(_analysis_to_dict(sc.normal)),
            disrupted_json=json.dumps(_analysis_to_dict(sc.disrupted)),
            recovered_json=json.dumps(_analysis_to_dict(recovered)),
            comparison_json=json.dumps(comparison),
        ))
        for rid, qty in sc.disrupted.route_flows.items():
            s.add(dbm.FlowAllocationRow(simulation_run_id=run_id, route_id=rid, quantity=qty, state="disrupted"))
        for rid, qty in recovered.route_flows.items():
            s.add(dbm.FlowAllocationRow(simulation_run_id=run_id, route_id=rid, quantity=qty, state="recovered"))
        for rid in recovered.bottlenecks:
            s.add(dbm.RecoveryActionRow(simulation_run_id=run_id, action="mitigate", entity_id=rid, note="bottleneck"))
        s.commit()

    return {
        "id": run_id,
        "scenario_id": scenario_id,
        "normal": _analysis_to_dict(sc.normal),
        "disrupted": _analysis_to_dict(sc.disrupted),
        "recovered": _analysis_to_dict(recovered),
        "comparison": comparison,
        "directly_affected": sc.directly_affected,
        "indirectly_affected": sc.indirectly_affected,
        "shortage_regions": sc.shortage_regions,
        "bottlenecks": sc.bottlenecks,
        "affected_routes": sc.affected_routes,
    }


@app.get("/api/simulations/history")
def simulations_history(request: Request) -> list[dict]:
    with SessionLocal() as s:
        user = _require_user(s, request)
        rows = s.scalars(
            select(dbm.SimulationRunRow)
            .where(dbm.SimulationRunRow.user_id == user.id)
            .order_by(dbm.SimulationRunRow.created_at.desc())
        ).all()
        return [{
            "id": r.id, "scenario_id": r.scenario_id, "created_at": r.created_at,
            "normal": json.loads(r.normal_json), "disrupted": json.loads(r.disrupted_json),
            "recovered": json.loads(r.recovered_json), "comparison": json.loads(r.comparison_json),
        } for r in rows]


@app.get("/api/simulations/{run_id}")
def simulations_detail(run_id: str, request: Request) -> dict:
    with SessionLocal() as s:
        user = _require_user(s, request)
        r = s.scalar(select(dbm.SimulationRunRow).where(
            dbm.SimulationRunRow.id == run_id,
            dbm.SimulationRunRow.user_id == user.id,
        ))
        if r is None:
            raise HTTPException(status_code=404, detail="simulation not found")
        return {
            "id": r.id, "scenario_id": r.scenario_id, "created_at": r.created_at,
            "normal": json.loads(r.normal_json), "disrupted": json.loads(r.disrupted_json),
            "recovered": json.loads(r.recovered_json), "comparison": json.loads(r.comparison_json),
        }


@app.get("/api/simulations/{run_id}/export")
def simulations_export(run_id: str, request: Request) -> Response:
    with SessionLocal() as s:
        user = _require_user(s, request)
        r = s.scalar(select(dbm.SimulationRunRow).where(
            dbm.SimulationRunRow.id == run_id,
            dbm.SimulationRunRow.user_id == user.id,
        ))
        if r is None:
            raise HTTPException(status_code=404, detail="simulation not found")
        comparison = json.loads(r.comparison_json)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["metric", "normal", "disrupted", "recovered"])
    for row in comparison:
        w.writerow([row["metric"], row["normal"], row["disrupted"], row["recovered"]])
    return Response(content=buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="ripple-{run_id}.csv"'})


# ---- recovery ----
@app.post("/api/recovery/plan-all")
def recovery_plan_all(req: RecoveryRequest) -> dict:
    d = Disruption(type=req.disruption.type, target_id=req.disruption.target_id, severity=req.disruption.severity)
    try:
        disrupted_net = apply_disruption(_DEMO, d)
        disrupted = simulate(_DEMO, d).disrupted
    except KeyError:
        raise HTTPException(status_code=400, detail="invalid disruption target") from None
    from engine.recovery import recover_all
    return recover_all(disrupted_net, disrupted=disrupted, priority=req.priority, priority_penalty=req.priority_penalty)


@app.post("/api/recovery/plan")
def recovery_plan(req: RecoveryRequest) -> dict:
    d = Disruption(type=req.disruption.type, target_id=req.disruption.target_id, severity=req.disruption.severity)
    try:
        disrupted_net = apply_disruption(_DEMO, d)
        disrupted = simulate(_DEMO, d).disrupted
    except KeyError:
        raise HTTPException(status_code=400, detail="invalid disruption target") from None
    plan = recover(
        disrupted_net, req.strategy, disrupted=disrupted,
        priority=req.priority, priority_penalty=req.priority_penalty,
    )
    out = asdict(plan)
    out["analysis"] = _analysis_to_dict(plan.analysis) if plan.analysis else None
    return out


# ---- criticality ----
@app.post("/api/simulations/compare")
def simulations_compare(req: CompareRequest) -> dict:
    disruptions = [Disruption(type=d.type, target_id=d.target_id, severity=d.severity) for d in req.disruptions]
    try:
        return compare_scenarios(_DEMO, disruptions)
    except KeyError:
        raise HTTPException(status_code=400, detail="invalid disruption target") from None


@app.post("/api/criticality/analyse")
def criticality_analyse(_req: CriticalityRequest | None = None) -> list[dict]:
    return [asdict(c) for c in criticality(_DEMO)]
