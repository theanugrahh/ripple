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

test("wake button shows a busy state while the server responds", async ({ page }) => {
  await page.route("**/api/health", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });

  await page.goto("/");
  await page.getByRole("button", { name: /wake up the server/i }).click();

  await expect(page.getByRole("button", { name: /please wait/i })).toBeDisabled();
  await expect(page.getByTestId("wake-spinner")).toBeVisible();
  await expect(page.getByRole("status")).toContainText(/waking ripple/i);
  await expect(page.getByRole("button", { name: /use test profile/i })).toBeVisible();
});

test("failed wake can be retried", async ({ page }) => {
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

  await expect(page.getByRole("alert")).toContainText(/could not wake/i);
  await expect(page.getByRole("button", { name: /try again/i })).toBeEnabled();

  await page.getByRole("button", { name: /try again/i }).click();
  await expect(page.getByRole("button", { name: /use test profile/i })).toBeVisible();
  expect(attempts).toBeGreaterThanOrEqual(2);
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
