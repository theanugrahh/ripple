import { defineConfig } from "@playwright/test";

const python = process.env.PYTHON || (process.env.CI ? "python" : ".venv/bin/python");

export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  workers: 1,
  use: {
    baseURL: "http://localhost:5173",
    channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || "chrome",
  },
  webServer: [
    {
      command: `RIPPLE_ENV=development RIPPLE_DB=sqlite:////tmp/ripple_e2e.db ${python} -m uvicorn app.main:app --host 127.0.0.1 --port 8000`,
      cwd: "..",
      url: "http://127.0.0.1:8000/api/health",
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command: "npm run dev",
      url: "http://localhost:5173",
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
  ],
});
