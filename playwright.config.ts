import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const PORT = 3210;
const COMPILER_PORT = 8210;
const TOKEN = "browser-tests-only-token";
/** Where the Arduino toolchain is; tests that compile are skipped without it. */
const ROOT = process.env.ARDUINO_ROOT ?? "/opt/arduino";
const compiler = existsSync(ROOT);

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  metadata: { compiler },
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, testIgnore: /phone/ },
    { name: "phone", use: { ...devices["Pixel 7"] }, testMatch: /phone/ },
  ],
  webServer: [
    {
      command: `npm run start -- -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      env: { COMPILE_SERVICE_URL: compiler ? `http://127.0.0.1:${COMPILER_PORT}` : "", COMPILE_SERVICE_TOKEN: TOKEN, OPENAI_API_KEY: "" },
    },
    ...(compiler
      ? [{ command: "node compile-service/server.mjs", port: COMPILER_PORT, env: { PORT: String(COMPILER_PORT), COMPILE_TOKEN: TOKEN, ARDUINO_ROOT: ROOT } }]
      : []),
  ],
});
