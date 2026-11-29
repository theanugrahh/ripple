import os

os.environ.setdefault("RIPPLE_DB", "sqlite:////tmp/ripple_test_api.db")
os.environ.setdefault("RIPPLE_ENV", "development")
os.environ.setdefault("RIPPLE_ALLOWED_ORIGINS", "https://app.example.com")

from fastapi.testclient import TestClient  # noqa: E402
from starlette.requests import Request  # noqa: E402

from app.main import app  # noqa: E402
import app.main as main  # noqa: E402

client = TestClient(app)
assert client.post("/api/auth/test-profile").status_code == 200


def test_auth_responses_do_not_expose_session_token():
    r = client.post("/api/auth/test-profile")

    assert r.status_code == 200
    assert "token" not in r.json()


def test_health_endpoint_is_public():
    anon = TestClient(app)
    r = anon.get("/api/health")
    assert r.status_code == 200, r.text
    assert r.json() == {"status": "ok"}


def test_auth_requires_login_and_profile():
    anon = TestClient(app)
    assert anon.get("/api/network/demo").status_code == 401
    me = client.get("/api/auth/me")
    assert me.status_code == 200 and me.json()["role"] == "demo"
    upd = client.put("/api/auth/profile", json={"name": "Test User", "company": "Ripple"})
    assert upd.status_code == 200 and upd.json()["name"] == "Test User"


def test_register_login_logout():
    fresh = TestClient(app)
    email = f"user-{__import__('uuid').uuid4().hex[:8]}@example.com"
    reg = fresh.post("/api/auth/register", json={
        "email": email, "password": "correct-horse-9", "name": "A", "company": "B",
        "accept_terms": True, "accept_privacy": True, "accept_data": True,
    })
    assert reg.status_code == 200, reg.text
    assert fresh.get("/api/auth/me").status_code == 200
    assert fresh.post("/api/auth/logout").status_code == 200
    assert fresh.get("/api/auth/me").status_code == 401
    login = TestClient(app).post("/api/auth/login", json={"email": email, "password": "correct-horse-9"})
    assert login.status_code == 200
    assert login.json()["email"] == email
    bad = TestClient(app).post("/api/auth/login", json={"email": email, "password": "wrong-pass"})
    assert bad.status_code == 401


def test_auth_errors_have_stable_codes_and_friendly_messages():
    payload = {
        "email": f"duplicate-{__import__('uuid').uuid4().hex[:8]}@example.com",
        "password": "correct-horse-9", "name": "A", "company": "B",
        "accept_terms": True, "accept_privacy": True, "accept_data": True,
    }
    assert TestClient(app).post("/api/auth/register", json=payload).status_code == 200

    duplicate = TestClient(app).post("/api/auth/register", json=payload)
    assert duplicate.status_code == 409
    detail = duplicate.json()["detail"]
    assert detail["code"] == "email_already_registered"
    assert "already" in detail["message"].lower()

    invalid = TestClient(app).post("/api/auth/register", json={**payload, "email": "sdfsd@sdfsd"})
    assert invalid.status_code == 422
    invalid_detail = invalid.json()["detail"]
    assert set(invalid_detail) == {"code", "message", "field"}
    assert invalid_detail["code"] == "validation_error"
    assert invalid_detail["field"] == "email"
    assert "valid email" in invalid_detail["message"].lower()
    assert "pattern" not in invalid.text and "ctx" not in invalid.text

    wrong = TestClient(app).post("/api/auth/login", json={"email": payload["email"], "password": "wrong-pass"})
    assert wrong.status_code == 401
    wrong_detail = wrong.json()["detail"]
    assert wrong_detail["code"] == "invalid_credentials"
    assert "incorrect" in wrong_detail["message"].lower()


def test_register_requires_notices():
    anon = TestClient(app)
    r = anon.post("/api/auth/register", json={
        "email": "no-consent@example.com", "password": "correct-horse-9",
        "accept_terms": False, "accept_privacy": True, "accept_data": True,
    })
    assert r.status_code == 400


def test_demo_network():
    r = client.get("/api/network/demo")
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["nodes"]) == 16
    assert len(body["routes"]) > 0


def test_metrics():
    r = client.get("/api/network/metrics")
    assert r.status_code == 200, r.text
    m = r.json()
    assert m["fulfilled"] > 0
    assert "fulfilment_rate" in m and "unmet_demand" in m and "total_cost" in m


def test_simulation_run_history_detail_export():
    payload = {"disruption": {"type": "supplier_shutdown", "target_id": "chipco", "severity": 100.0}}
    r = client.post("/api/simulations/run", json=payload)
    assert r.status_code == 200, r.text
    run = r.json()
    sid = run["id"]
    assert run["disrupted"]["fulfilled"] <= run["normal"]["fulfilled"] + 1e-6
    assert run["comparison"], "comparison table"

    h = client.get("/api/simulations/history")
    assert h.status_code == 200
    assert any(x["id"] == sid for x in h.json())

    d = client.get(f"/api/simulations/{sid}")
    assert d.status_code == 200 and d.json()["id"] == sid

    e = client.get(f"/api/simulations/{sid}/export")
    assert e.status_code == 200
    assert "text/csv" in e.headers["content-type"]
    assert "fulfilment_rate" in e.text or "fulfilled" in e.text


def test_recovery_plan():
    payload = {
        "disruption": {"type": "supplier_shutdown", "target_id": "chipco", "severity": 100.0},
        "strategy": "maximum_fulfilment",
    }
    r = client.post("/api/recovery/plan", json=payload)
    assert r.status_code == 200, r.text
    plan = r.json()
    assert plan["strategy"] == "maximum_fulfilment"
    assert "recovered_quantity" in plan and "unmet_demand" in plan and "recovery_cost" in plan


def test_criticality():
    r = client.post("/api/criticality/analyse", json={})
    assert r.status_code == 200, r.text
    ranked = r.json()
    assert isinstance(ranked, list) and ranked
    assert ranked[0]["impact"] >= ranked[-1]["impact"]


def test_invalid_disruption_rejected():
    r = client.post("/api/simulations/run", json={"disruption": {"type": "nope", "target_id": "x", "severity": 50.0}})
    assert r.status_code in (400, 422)


def test_unsafe_inputs_rejected():
    valid = {"type": "supplier_shutdown", "target_id": "chipco", "severity": 100.0}
    cases = [
        ("/api/simulations/run", {"disruption": {**valid, "severity": 101.0}}),
        ("/api/simulations/run", {"disruption": {**valid, "target_id": ""}}),
        ("/api/simulations/run", {"disruption": {**valid, "target_id": "x" * 65}}),
        ("/api/recovery/plan", {"disruption": valid, "priority_penalty": -1.0}),
        ("/api/simulations/compare", {"disruptions": [valid] * 21}),
        ("/api/auth/register", {
            "email": "not-an-email", "password": "correct-horse-9",
            "accept_terms": True, "accept_privacy": True, "accept_data": True,
        }),
    ]
    for path, payload in cases:
        assert client.post(path, json=payload).status_code == 422, path


def test_unknown_target_error_is_generic():
    r = client.post("/api/simulations/run", json={
        "disruption": {"type": "supplier_shutdown", "target_id": "does-not-exist", "severity": 100.0},
    })
    assert r.status_code == 400
    assert "unknown target" not in r.text.lower()
    assert "does-not-exist" not in r.text


def test_simulation_history_and_exports_are_user_scoped():
    def register(email: str) -> TestClient:
        c = TestClient(app)
        r = c.post("/api/auth/register", json={
            "email": email, "password": "correct-horse-9", "name": "A", "company": "B",
            "accept_terms": True, "accept_privacy": True, "accept_data": True,
        })
        assert r.status_code == 200, r.text
        return c

    owner = register(f"owner-{__import__('uuid').uuid4().hex[:8]}@example.com")
    other = register(f"other-{__import__('uuid').uuid4().hex[:8]}@example.com")
    run = owner.post("/api/simulations/run", json={
        "disruption": {"type": "supplier_shutdown", "target_id": "chipco", "severity": 100.0},
    })
    assert run.status_code == 200, run.text
    run_id = run.json()["id"]

    other_history = other.get("/api/simulations/history")
    assert other_history.status_code == 200
    assert all(item["id"] != run_id for item in other_history.json())
    assert other.get(f"/api/simulations/{run_id}").status_code == 404
    assert other.get(f"/api/simulations/{run_id}/export").status_code == 404


def test_rate_limit_returns_429(monkeypatch):
    monkeypatch.setattr(main, "_RATE_LIMIT", 2, raising=False)
    monkeypatch.setattr(main, "_RATE_BUCKETS", {})
    c = TestClient(app)
    c.cookies.set("ripple_session", "rate-limit-probe")
    codes = [c.get("/api/auth/me").status_code for _ in range(3)]
    assert codes == [401, 401, 429]


def test_rate_limit_ignores_cookie_rotation(monkeypatch):
    monkeypatch.setattr(main, "_RATE_LIMIT", 1, raising=False)
    monkeypatch.setattr(main, "_RATE_BUCKETS", {})
    c = TestClient(app)
    codes = []
    for i in range(3):
        c.cookies.set("ripple_session", f"rotate-{i}")
        codes.append(c.get("/api/auth/me").status_code)
    assert codes == [401, 429, 429]


def test_test_profile_requires_production_opt_in(monkeypatch):
    monkeypatch.setenv("RIPPLE_ENV", "staging")
    monkeypatch.delenv("RIPPLE_ALLOW_TEST_PROFILE", raising=False)
    anon = TestClient(app)
    assert anon.post("/api/auth/test-profile").status_code == 404
    monkeypatch.setenv("RIPPLE_ENV", "production")
    monkeypatch.delenv("RIPPLE_ALLOW_TEST_PROFILE", raising=False)
    anon = TestClient(app)
    assert anon.post("/api/auth/test-profile").status_code == 404
    monkeypatch.setenv("RIPPLE_ALLOW_TEST_PROFILE", "1")
    assert anon.post("/api/auth/test-profile").status_code == 200


def test_unhandled_errors_are_generic(monkeypatch):
    def boom(*_args, **_kwargs):
        raise RuntimeError("database password leaked")

    monkeypatch.setattr(main, "analyse_network", boom)
    r = client.get("/api/network/metrics")
    assert r.status_code == 500
    assert r.json() == {"detail": "internal server error"}
    assert "database password leaked" not in r.text


def test_cross_site_unsafe_request_rejected():
    r = client.post(
        "/api/simulations/compare",
        headers={"Origin": "https://evil.example"},
        json={"disruptions": []},
    )
    assert r.status_code == 403


def test_same_site_and_safe_requests_keep_working():
    cross_site_get = client.get(
        "/api/network/demo", headers={"Origin": "https://evil.example"}
    )
    assert cross_site_get.status_code == 200

    same_site_post = client.post(
        "/api/simulations/compare",
        headers={"Origin": "http://testserver"},
        json={"disruptions": []},
    )
    assert same_site_post.status_code != 403


def test_security_headers_are_applied():
    r = client.get("/api/network/demo")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["referrer-policy"] == "no-referrer"
    assert r.headers["cache-control"] == "no-store"
    assert r.headers["strict-transport-security"] == "max-age=31536000; includeSubDomains"
    assert r.headers["content-security-policy"] == main._SECURITY_HEADERS["content-security-policy"]
    assert r.headers["vary"] == "Origin"


def test_malformed_origin_is_rejected():
    r = client.post("/api/auth/login", headers={"Origin": "http://["}, json={"email": "nobody@example.com", "password": "x"})
    assert r.status_code == 403


def test_session_cookie_secure_defaults_and_env_parsing(monkeypatch):
    monkeypatch.setenv("RIPPLE_ENV", "production")
    monkeypatch.delenv("RIPPLE_SECURE_COOKIE", raising=False)
    secure_client = TestClient(app)
    email = f"secure-{__import__('uuid').uuid4().hex[:8]}@example.com"
    registered = secure_client.post("/api/auth/register", json={
        "email": email, "password": "correct-horse-9", "name": "A", "company": "B",
        "accept_terms": True, "accept_privacy": True, "accept_data": True,
    })
    assert "Secure" in registered.headers["set-cookie"]

    monkeypatch.setenv("RIPPLE_SECURE_COOKIE", "0")
    still_secure_client = TestClient(app)
    email = f"insecure-{__import__('uuid').uuid4().hex[:8]}@example.com"
    registered = still_secure_client.post("/api/auth/register", json={
        "email": email, "password": "correct-horse-9", "name": "A", "company": "B",
        "accept_terms": True, "accept_privacy": True, "accept_data": True,
    })
    assert "Secure" in registered.headers["set-cookie"]

    monkeypatch.setenv("RIPPLE_ENV", "development")
    insecure_client = TestClient(app)
    email = f"dev-insecure-{__import__('uuid').uuid4().hex[:8]}@example.com"
    registered = insecure_client.post("/api/auth/register", json={
        "email": email, "password": "correct-horse-9", "name": "A", "company": "B",
        "accept_terms": True, "accept_privacy": True, "accept_data": True,
    })
    assert "Secure" not in registered.headers["set-cookie"]


def test_db_kwargs_are_portable_across_sqlite_and_postgres():
    assert main._db_kwargs("sqlite:///./ripple.db") == {"check_same_thread": False}
    assert main._db_kwargs("postgresql+psycopg://user:pass@db:5432/ripple") == {}


def test_cors_allows_only_configured_origin_with_credentials():
    allowed = TestClient(app).options(
        "/api/network/demo",
        headers={
            "Origin": "https://app.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert allowed.headers["access-control-allow-origin"] == "https://app.example.com"
    assert allowed.headers["access-control-allow-credentials"] == "true"

    rejected = TestClient(app).options(
        "/api/network/demo",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in rejected.headers


def test_cross_site_session_cookie_is_same_site_none_and_secure(monkeypatch):
    monkeypatch.setenv("RIPPLE_ENV", "production")
    monkeypatch.setenv("RIPPLE_COOKIE_SAMESITE", "none")
    monkeypatch.delenv("RIPPLE_SECURE_COOKIE", raising=False)
    cross_site = TestClient(app)
    email = f"cross-site-{__import__('uuid').uuid4().hex[:8]}@example.com"
    registered = cross_site.post("/api/auth/register", headers={"Origin": "https://app.example.com"}, json={
        "email": email, "password": "correct-horse-9", "name": "A", "company": "B",
        "accept_terms": True, "accept_privacy": True, "accept_data": True,
    })
    cookie = registered.headers["set-cookie"].lower()
    assert "samesite=none" in cookie
    assert "secure" in cookie


def test_hosted_session_cookie_is_same_site_lax(monkeypatch):
    monkeypatch.setenv("RIPPLE_ENV", "production")
    monkeypatch.setenv("RIPPLE_ALLOWED_ORIGINS", "https://goripple.pages.dev")
    monkeypatch.setenv("RIPPLE_COOKIE_SAMESITE", "lax")
    monkeypatch.delenv("RIPPLE_SECURE_COOKIE", raising=False)
    hosted = TestClient(app)
    email = f"hosted-{__import__('uuid').uuid4().hex[:8]}@example.com"
    registered = hosted.post("/api/auth/register", headers={"Origin": "https://goripple.pages.dev"}, json={
        "email": email, "password": "correct-horse-9", "name": "A", "company": "B",
        "accept_terms": True, "accept_privacy": True, "accept_data": True,
    })
    cookie = registered.headers["set-cookie"].lower()
    assert "samesite=lax" in cookie
    assert "secure" in cookie


def test_wildcard_origin_is_never_allowed(monkeypatch):
    monkeypatch.setenv("RIPPLE_ENV", "production")
    monkeypatch.setenv("RIPPLE_ALLOWED_ORIGINS", "*")
    assert main._allowed_origins() == []


def test_cross_site_cookie_requires_origin_on_unsafe_requests(monkeypatch):
    monkeypatch.setenv("RIPPLE_COOKIE_SAMESITE", "none")
    r = TestClient(app).post("/api/auth/login", json={"email": "nobody@example.com", "password": "x"})
    assert r.status_code == 403


def _rate_request(headers):
    return Request({
        "type": "http",
        "method": "GET",
        "path": "/api/health",
        "query_string": b"",
        "scheme": "http",
        "server": ("testserver", 80),
        "client": ("127.0.0.1", 1234),
        "headers": [(key.lower().encode("ascii"), value.encode("latin-1")) for key, value in headers.items()],
    })


def test_rate_key_uses_trusted_cloudflare_visitor_ip(monkeypatch):
    monkeypatch.setenv("RIPPLE_PROXY_TOKEN", "proxy-secret")
    request = _rate_request({
        "x-ripple-visitor-ip": "203.0.113.9",
        "x-ripple-proxy-token": "proxy-secret",
    })
    assert main._rate_key(request) == "ip:203.0.113.9"


def test_rate_key_ignores_spoofed_visitor_ip(monkeypatch):
    monkeypatch.setenv("RIPPLE_PROXY_TOKEN", "proxy-secret")
    request = _rate_request({
        "x-ripple-visitor-ip": "203.0.113.9",
        "x-ripple-proxy-token": "wrong-secret",
    })
    assert main._rate_key(request) == "ip:127.0.0.1"


def test_rate_key_ignores_non_ascii_proxy_token(monkeypatch):
    monkeypatch.setenv("RIPPLE_PROXY_TOKEN", "proxy-secret")
    request = _rate_request({
        "x-ripple-visitor-ip": "203.0.113.9",
        "x-ripple-proxy-token": "ÿ",
    })
    assert main._rate_key(request) == "ip:127.0.0.1"


def test_rate_key_ignores_non_ascii_configured_token(monkeypatch):
    monkeypatch.setenv("RIPPLE_PROXY_TOKEN", "ÿ")
    request = _rate_request({
        "x-ripple-visitor-ip": "203.0.113.9",
        "x-ripple-proxy-token": "proxy-secret",
    })
    assert main._rate_key(request) == "ip:127.0.0.1"
