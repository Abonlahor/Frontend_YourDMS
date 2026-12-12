// Cấu hình Playwright cho bộ E2E YourDMS: tự khởi động BE cục bộ (SQLite tạm + dữ liệu mẫu) và FE ở cổng 3999.
import { defineConfig, devices } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const apiPort = process.env.E2E_API_PORT || "5080";
const webPort = process.env.E2E_WEB_PORT || "3999";
const reuse = process.env.E2E_REUSE_SERVERS === "1";

export default defineConfig({
  testDir: "./specs",
  timeout: 60_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: "disabled" } },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${webPort}`,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    trace: "off",
    screenshot: "only-on-failure"
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], ...(process.env.E2E_CHROME_CHANNEL ? { channel: process.env.E2E_CHROME_CHANNEL } : {}) } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, testIgnore: /visual\.spec/ }
  ],
  webServer: [
    {
      command: "node scripts/start-backend.mjs",
      cwd: here,
      url: `http://localhost:${apiPort}/health`,
      timeout: 300_000,
      reuseExistingServer: reuse,
      stdout: "ignore",
      stderr: "pipe"
    },
    {
      command: "node server.js",
      cwd: path.resolve(here, "../.."),
      url: `http://localhost:${webPort}/healthz`,
      timeout: 30_000,
      reuseExistingServer: reuse,
      env: { PORT: webPort, API_BASE_URL: `http://localhost:${apiPort}` }
    }
  ]
});
