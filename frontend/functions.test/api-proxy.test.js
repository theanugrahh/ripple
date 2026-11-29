import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { onRequest } from "../../functions/api/[[path]].js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("forwards safe headers, query, body, and visitor identity", async () => {
  let captured;
  globalThis.fetch = async (target, init) => {
    captured = { target: new URL(target), init };
    return new Response("created", {
      status: 201,
      headers: {
        "content-type": "text/plain",
        "set-cookie": "ripple_session=abc; HttpOnly",
        location: "https://evil.example/steal",
        "x-powered-by": "secret",
      },
    });
  };

  const response = await onRequest({
    request: new Request("https://goripple.pages.dev/api/auth/me?x=1", {
      method: "POST",
      body: JSON.stringify({ x: 1 }),
      headers: {
        host: "goripple.pages.dev",
        cookie: "ripple_session=abc",
        "content-type": "application/json",
        accept: "application/json",
        origin: "https://goripple.pages.dev",
        authorization: "Bearer leak",
        referer: "https://example.com",
        "x-forwarded-for": "203.0.113.1",
        "cf-connecting-ip": "203.0.113.9",
      },
    }),
    env: {
      API_ORIGIN: "https://api.example.test/",
      RIPPLE_PROXY_TOKEN: "proxy-secret",
    },
  });

  assert.equal(captured.target.origin, "https://api.example.test");
  assert.equal(captured.target.pathname, "/api/auth/me");
  assert.equal(captured.target.search, "?x=1");
  assert.equal(captured.init.method, "POST");
  assert.ok(captured.init.body);

  const headers = new Headers(captured.init.headers);
  assert.equal(headers.get("cookie"), "ripple_session=abc");
  assert.equal(headers.get("content-type"), "application/json");
  assert.equal(headers.get("accept"), "application/json");
  assert.equal(headers.get("origin"), "https://goripple.pages.dev");
  assert.equal(headers.get("x-ripple-visitor-ip"), "203.0.113.9");
  assert.equal(headers.get("x-ripple-proxy-token"), "proxy-secret");
  assert.equal(headers.get("host"), null);
  assert.equal(headers.get("authorization"), null);
  assert.equal(headers.get("referer"), null);
  assert.equal(headers.get("x-forwarded-for"), null);

  assert.equal(response.status, 201);
  assert.equal(await response.text(), "created");
  assert.equal(response.headers.get("set-cookie"), "ripple_session=abc; HttpOnly");
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.headers.get("x-powered-by"), null);
});

test("rejects targets that escape the configured origin", async () => {
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response("unexpected");
  };

  const response = await onRequest({
    request: new Request("https://goripple.pages.dev//evil.example/steal"),
    env: { API_ORIGIN: "https://api.example.test" },
  });

  assert.equal(response.status, 400);
  assert.equal(called, false);
});

test("drops unsafe redirect locations", async () => {
  const locations = ["//evil.example/steal", "/\\evil.example/steal", "javascript:alert(1)"];

  for (const location of locations) {
    globalThis.fetch = async () => new Response(null, { status: 200, headers: { location } });

    const response = await onRequest({
      request: new Request("https://goripple.pages.dev/api/auth/login"),
      env: { API_ORIGIN: "https://api.example.test" },
    });

    assert.equal(response.headers.get("location"), null, location);
  }
});

test("fails closed when API_ORIGIN is missing or insecure", async () => {
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response("unexpected");
  };

  for (const env of [{}, { API_ORIGIN: "http://api.example.test" }]) {
    const response = await onRequest({
      request: new Request("https://goripple.pages.dev/api/health"),
      env,
    });

    assert.equal(response.status, 500);
    assert.equal(called, false);
  }
});

test("omits visitor identity headers when proxy token is not configured", async () => {
  let captured;
  globalThis.fetch = async (target, init) => {
    captured = { target: new URL(target), init };
    return new Response(null, { status: 204 });
  };

  const response = await onRequest({
    request: new Request("https://goripple.pages.dev/api/health", {
      headers: { "cf-connecting-ip": "203.0.113.9" },
    }),
    env: { API_ORIGIN: "https://api.example.test" },
  });

  const headers = new Headers(captured.init.headers);
  assert.equal(headers.get("x-ripple-visitor-ip"), null);
  assert.equal(headers.get("x-ripple-proxy-token"), null);
  assert.equal(response.status, 204);
});
