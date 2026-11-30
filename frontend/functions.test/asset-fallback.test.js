import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);

test("missing hashed assets do not fall back to the SPA shell", () => {
  const notFound = readFileSync(new URL("public/assets/404.html", root), "utf8");
  const routes = JSON.parse(readFileSync(new URL("public/_routes.json", root), "utf8"));

  assert.match(notFound, /Asset not found/i);
  assert.equal(existsSync(new URL("public/404.html", root)), false);
  assert.ok(routes.exclude.includes("/assets/*"));
});
