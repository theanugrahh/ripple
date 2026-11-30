import { test, expect } from "@playwright/test";
import { wakeServer } from "./helpers.js";

test("welcome splash is the first screen", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  await expect(page.getByRole("heading", { name: "Welcome to Ripple", exact: true })).toBeVisible();
  await expect(page.getByText(/Model a disruption\. Compare recovery plans\. Keep the chain moving\./)).toBeVisible();
  await expect(page.getByRole("button", { name: /wake up the server/i })).toBeVisible();
  await expect(page.getByTestId("cold-start-warning")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /use test profile/i })).toHaveCount(0);
});

test("wake button shows a busy state while waiting without a hard cutoff", async ({ page }) => {
  await page.route("**/api/health", async (route) => {
    await route.fulfill({ status: 503, contentType: "application/json", body: '{"detail":"offline"}' });
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();

  await expect(page.getByRole("button", { name: /please wait/i })).toBeDisabled();
  await expect(page.getByTestId("wake-spinner")).toBeVisible();
  await expect(page.getByTestId("wake-elapsed")).toBeVisible();
  await expect(page.getByTestId("wake-countdown")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(/waking ripple/i);
});

test("waiting screen has a pulse game that can be played while the server wakes", async ({ page }) => {
  let releaseHealth: (() => void) | undefined;
  await page.route("**/api/health", async (route) => {
    await new Promise<void>((resolve) => {
      releaseHealth = resolve;
    });
    await route.continue();
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();

  const pulse = page.getByRole("button", { name: /pulse the ripple/i });
  await expect(pulse).toBeVisible();
  await expect(page.getByTestId("pulse-count")).toHaveText("0");
  await pulse.click();
  await pulse.click();
  await expect(page.getByTestId("pulse-count")).toHaveText("2");

  releaseHealth?.();
  await expect(page.getByRole("button", { name: /use test profile/i })).toBeVisible();
});

test("waiting feedback keeps counting past the old cutoff", async ({ page }) => {
  await page.clock.pauseAt(new Date("2026-01-01T00:00:00Z"));
  await page.route("**/api/health", async (route) => {
    await route.fulfill({ status: 503, contentType: "application/json", body: '{"detail":"offline"}' });
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();

  await expect(page.getByTestId("wake-elapsed")).toHaveText("0:00");
  await page.clock.runFor(2_000);
  await expect(page.getByTestId("wake-elapsed")).toHaveText("0:02");
  await page.clock.runFor(90_000);
  await expect(page.getByTestId("wake-elapsed")).toHaveText("1:32");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /please wait/i })).toBeDisabled();
  await expect(page.getByRole("status")).toContainText(/still waking/i);
});

test("cold-start 503s are retried until the server comes up", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/health", async (route) => {
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 503, contentType: "application/json", body: '{"detail":"offline"}' });
      return;
    }
    await route.continue();
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();

  await expect(page.getByTestId("wake-elapsed")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /use test profile/i })).toBeVisible();
  expect(attempts).toBeGreaterThanOrEqual(2);
});

test("cold-start proxy 502s keep the app waiting instead of showing an error", async ({ page }) => {
  await page.clock.pauseAt(new Date("2026-01-01T00:00:00Z"));
  await page.route("**/api/health", async (route) => {
    await route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad Gateway</html>" });
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();
  await page.clock.runFor(120_000);

  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /please wait/i })).toBeDisabled();
  await expect(page.getByRole("status")).toContainText(/still waking/i);
});

test("a 502 from the session check is retried instead of failing the wake", async ({ page }) => {
  let sessionAttempts = 0;
  await page.clock.pauseAt(new Date("2026-01-01T00:00:00Z"));
  await page.route("**/api/auth/me", async (route) => {
    sessionAttempts += 1;
    if (sessionAttempts === 1) {
      await route.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad Gateway</html>" });
      return;
    }
    await route.continue();
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();
  await expect.poll(() => sessionAttempts).toBeGreaterThanOrEqual(1);
  await page.clock.runFor(3_000);
  await expect.poll(() => sessionAttempts).toBeGreaterThanOrEqual(2);

  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /use test profile/i })).toBeVisible();
});

test("a 403 from the session check fails immediately without retrying", async ({ page }) => {
  let sessionAttempts = 0;
  await page.route("**/api/auth/me", async (route) => {
    sessionAttempts += 1;
    await route.fulfill({ status: 403, contentType: "application/json", body: '{"detail":"forbidden"}' });
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();

  await expect(page.getByRole("alert")).toContainText(/could not wake/i);
  expect(sessionAttempts).toBe(1);
});

test("a long cold start eventually wakes without a retry button", async ({ page }) => {
  let attempts = 0;
  await page.clock.pauseAt(new Date("2026-01-01T00:00:00Z"));
  await page.route("**/api/health", async (route) => {
    attempts += 1;
    if (attempts <= 12) {
      await route.fulfill({ status: 503, contentType: "application/json", body: '{"detail":"offline"}' });
      return;
    }
    await route.continue();
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();
  await page.clock.runFor(150_000);

  await expect.poll(() => attempts).toBeGreaterThan(12);
  await expect(page.getByRole("button", { name: /use test profile/i })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("stop trying cancels the wake loop and resets the splash", async ({ page }) => {
  let healthCalls = 0;
  await page.route("**/api/health", async (route) => {
    healthCalls += 1;
    await route.fulfill({ status: 503, contentType: "application/json", body: '{"detail":"offline"}' });
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();
  await expect(page.getByTestId("wake-elapsed")).toBeVisible();
  await expect.poll(() => healthCalls).toBeGreaterThan(0);
  const callsAtStop = healthCalls;

  await page.getByRole("button", { name: /stop trying/i }).click();

  await expect(page.getByRole("button", { name: /wake up the server/i })).toBeEnabled();
  await expect(page.getByTestId("wake-elapsed")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.waitForTimeout(3_500);
  expect(healthCalls).toBe(callsAtStop);
});

test("waking returns an existing session to the app", async ({ page }) => {
  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome to Ripple", exact: true })).toBeVisible();

  await page.getByRole("button", { name: /wake up the server/i }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /use test profile/i })).toHaveCount(0);
});

test("direct login URL skips the splash", async ({ page }) => {
  await page.goto("/login");

  await expect(page.getByRole("button", { name: /use test profile/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Welcome to Ripple" })).toHaveCount(0);
});

test("test profile uses a same-origin cookie session without a bearer token", async ({ page, context }) => {
  const apiOrigins: string[] = [];
  const authHeaders: boolean[] = [];
  await context.route("**/api/auth/test-profile", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    expect(body).not.toContain('"token"');
    await route.fulfill({ response, body });
  });
  await context.route("**/api/network/demo", async (route) => {
    apiOrigins.push(new URL(route.request().url()).origin);
    authHeaders.push(Boolean(route.request().headers()["authorization"]));
    await route.continue();
  });

  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();

  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();
  await expect.poll(() => apiOrigins.length).toBeGreaterThan(0);
  expect(new Set(apiOrigins)).toEqual(new Set([new URL(page.url()).origin]));
  expect(authHeaders.some(Boolean)).toBe(false);
});
