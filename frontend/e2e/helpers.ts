import { expect, type Page } from "@playwright/test";

export async function wakeServer(page: Page) {
  await expect(page.getByRole("heading", { name: "Welcome to Ripple", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /wake up the server/i }).click();
  await expect(page.getByRole("button", { name: /use test profile/i })).toBeVisible();
}
