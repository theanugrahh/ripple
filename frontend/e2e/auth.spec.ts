import { expect, test } from "@playwright/test";

const input = {
  name: "Ada",
  company: "Ripple",
  email: "ada@example.com",
  password: "correct-horse-9",
};

async function fillRegisterForm(page: import("@playwright/test").Page, email = input.email) {
  await page.getByLabel("Name").fill(input.name);
  await page.getByLabel("Company").fill(input.company);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(input.password);
  for (const checkbox of await page.getByRole("checkbox").all()) await checkbox.check();
}

test("invalid email shows a clear warning before calling the API", async ({ page }) => {
  let registerCalled = false;
  await page.route("**/api/auth/register", async (route) => {
    registerCalled = true;
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.goto("/login");
  await page.getByRole("button", { name: "Create account" }).first().click();
  await fillRegisterForm(page, "sdfsd@sdfsd");
  await page.locator("form").getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("alert")).toContainText(/valid email address/i);
  await expect(page.getByRole("alert")).not.toContainText(/Error:|\{/);
  expect(registerCalled).toBe(false);
});

test("duplicate email shows a login suggestion instead of raw JSON", async ({ page }) => {
  await page.route("**/api/auth/register", async (route) => {
    await route.fulfill({
      status: 409,
      contentType: "application/json",
      body: JSON.stringify({ detail: { code: "email_already_registered", message: "You already have an account with this email. Log in instead." } }),
    });
  });

  await page.goto("/login");
  await page.getByRole("button", { name: "Create account" }).first().click();
  await fillRegisterForm(page);
  await page.locator("form").getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("alert")).toContainText(/already have an account/i);
  await expect(page.getByRole("alert")).toContainText(/log in instead/i);
  await expect(page.getByRole("alert")).not.toContainText(/Error:|\{/);
  expect(page.url()).toContain("/login");
});

test("wrong credentials show a readable warning", async ({ page }) => {
  await page.route("**/api/auth/login", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: { code: "invalid_credentials", message: "That email or password is incorrect." } }),
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill(input.email);
  await page.getByLabel("Password").fill("wrong-password");
  await page.locator("form").getByRole("button", { name: "Log in" }).click();

  await expect(page.getByRole("alert")).toContainText(/email or password is incorrect/i);
  await expect(page.getByRole("alert")).not.toContainText(/Error:|\{/);
});

test("missing consent shows a clear warning", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Create account" }).first().click();
  await page.getByLabel("Name").fill(input.name);
  await page.getByLabel("Email").fill(input.email);
  await page.getByLabel("Password").fill(input.password);
  await page.locator("form").getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("alert")).toContainText(/accept/i);
  await expect(page.getByRole("alert")).not.toContainText(/Error:|\{/);
});

test("typing /admin shows a restricted-area warning", async ({ page }) => {
  await page.goto("/admin");

  await expect(page.getByRole("heading", { name: /restricted area/i })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("/admin");
  await expect(page.getByRole("button", { name: /use test profile/i })).toHaveCount(0);
  expect(page.url()).toContain("/admin");

  await page.getByRole("button", { name: /go to login/i }).click();
  await expect(page.getByRole("button", { name: /use test profile/i })).toBeVisible();
});

test("unknown paths show a page-not-found warning", async ({ page }) => {
  await page.goto("/definitely-not-a-page");

  await expect(page.getByRole("heading", { name: /page not found/i })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("/definitely-not-a-page");

  await page.getByRole("button", { name: /go to home/i }).click();
  await expect(page.getByRole("heading", { name: "Welcome to Ripple" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});
