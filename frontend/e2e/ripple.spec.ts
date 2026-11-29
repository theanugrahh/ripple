import { test, expect } from "@playwright/test";
import { wakeServer } from "./helpers.js";

test("no disappearing elements + full flow", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Test User" })).toBeVisible();
  await expect(page.getByRole("button", { name: "View profile" })).toBeVisible();
  await page.getByRole("button", { name: "View profile" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await page.getByRole("button", { name: "Privacy Notice" }).click();
  await expect(page.getByRole("heading", { name: "Privacy Notice" })).toBeVisible();
  await expect(page.getByText(/stored in the service's hosted database/)).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await page.getByRole("button", { name: "Data Collection Notice" }).click();
  await expect(page.getByRole("heading", { name: "Data Collection Notice" })).toBeVisible();
  await expect(page.getByText(/shared fictional demo profile/)).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page.getByText("Synthetic electronics")).toBeVisible();
  await expect(page.locator('svg[role="img"]')).toBeVisible();
  await expect(page.getByText("Fulfilment rate")).toBeVisible();
  await expect(page.getByText("760", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Disruption Lab" })).toBeVisible();
  await page.getByRole("button", { name: "Simulate Disruption" }).click();
  await expect(page.locator(".react-flow__node").first()).toBeVisible();

  await page.getByRole("button", { name: "Recovery", exact: true }).click();
  await page.getByRole("button", { name: "Find Best Recovery Plan" }).click();
  await expect(page.getByText("Ripple Recovery Engine")).toBeVisible();

  await page.getByRole("button", { name: "Insights", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Critical Dependency Finder/ })).toBeVisible();
  await expect(page.getByText("Simulation history")).toBeVisible();

  expect(errors.filter((e) => !e.includes("401"))).toEqual([]);
});

test("mobile layout stays usable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test("shows progress while a simulation is running", async ({ page }) => {
  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();

  await page.route("**/api/simulations/run", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });

  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await page.getByRole("button", { name: "Simulate Disruption" }).click();
  await expect(page.getByTestId("app-progress")).toContainText(/simulating/i);
  await expect(page.getByTestId("app-progress")).toBeHidden();
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
});

test("changing disruption type selects a valid target", async ({ page }) => {
  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();

  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await page.locator("select").first().selectOption("route_blockage");
  expect(await page.locator("select").nth(1).inputValue()).toContain("->");
  await page.getByRole("button", { name: "Simulate Disruption" }).click();
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
});

test("failed logout keeps the session", async ({ page }) => {
  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();

  await page.route("**/api/auth/logout", (route) =>
    route.fulfill({ status: 429, contentType: "application/json", body: '{"detail":"too many requests"}' }),
  );
  await page.getByRole("button", { name: "View profile" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
});

test("successful logout clears user-scoped state", async ({ page }) => {
  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();

  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await page.getByRole("button", { name: "Simulate Disruption" }).click();
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page.getByText("Scenario comparison · Normal / Disrupted / Recovered")).toBeVisible();

  await page.getByRole("button", { name: "View profile" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: "Use test profile" })).toBeVisible();
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();
  await expect(page.getByText("Scenario comparison · Normal / Disrupted / Recovered")).toBeHidden();
});

test("stress test completes after Insights mounts", async ({ page }) => {
  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();
  await page.getByRole("button", { name: "Insights", exact: true }).click();
  await page.getByRole("button", { name: "Run stress test (all disruptions)" }).click();
  await expect(page.getByText("Running stress test…")).toBeHidden();
  await expect(page.getByText(/Most damaging:/)).toBeVisible();
});

test("in-flight simulation cannot leak into the next session", async ({ page }) => {
  const analysis = {
    fulfilled: 0, total_demand: 0, unmet_demand: 0, fulfilment_rate: 0, total_cost: 0,
    available_supply: 0, active_routes: 0, route_flows: {}, bottlenecks: [],
    demand_fulfilled: {}, demand_unmet: {},
  };
  const staleRun = {
    id: "stale-run", normal: analysis, disrupted: analysis, recovered: analysis,
    comparison: [{ metric: "Fulfilled", normal: 0, disrupted: 0, recovered: 0 }],
    directly_affected: [], indirectly_affected: [], shortage_regions: [], bottlenecks: [], affected_routes: [],
  };
  await page.route("**/api/simulations/run", async (route) => {
    await new Promise(resolve => setTimeout(resolve, 1200));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(staleRun) });
  });

  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();
  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await page.getByRole("button", { name: "Simulate Disruption" }).click();
  await expect(page.getByTestId("app-progress")).toBeVisible();

  await page.getByRole("button", { name: "Test User" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: "Use test profile" })).toBeVisible();
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();

  await page.waitForTimeout(1400);
  await expect(page.getByText("Scenario comparison · Normal / Disrupted / Recovered")).toBeHidden();
  await expect(page.getByTestId("app-progress")).toBeHidden();
});

test("sections expose one main heading", async ({ page }) => {
  await page.goto("/");
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();

  const h1 = page.locator("main").getByRole("heading", { level: 1 });
  for (const [button, name] of [
    ["Overview", /One disruption/],
    ["Network", /Network/],
    ["Simulate", /Disruption Lab/],
    ["Recovery", /Ripple Recovery Engine/],
    ["Insights", /Critical Dependency Finder/],
    ["Report", /Report/],
  ] as const) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText(name);
  }
});

test("app still loads on a slow connection", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 100,
    downloadThroughput: 1024 * 1024,
    uploadThroughput: 512 * 1024,
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();
});

test("does not show free-tier cold start warning", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("cold-start-warning")).toHaveCount(0);
  await wakeServer(page);
  await page.getByRole("button", { name: "Use test profile" }).click();
  await expect(page.getByRole("heading", { name: /One disruption/ })).toBeVisible();
  await expect(page.getByTestId("cold-start-warning")).toHaveCount(0);
});
