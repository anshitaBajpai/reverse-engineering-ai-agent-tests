// Tests against the real UAT site, with a real backend.
//
//   npm run uat                 run the UAT tests
//   npm run uat -- --headed     the same, and watch the browser
//
// Settings come from .env on your computer, or from repository secrets on GitHub.
// This is separate from playwright.config.js, which never leaves your computer.

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const envFile = fileURLToPath(new URL(".env", import.meta.url));
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

// HyperExecute may leave "${{...}}" behind for a secret that was never set.
for (const [name, value] of Object.entries(process.env)) {
  if (value.startsWith("${{.secrets.")) delete process.env[name];
}

const missing = ["UAT_URL", "UAT_USERNAME", "UAT_PASSWORD"].filter((name) => !process.env[name]);
if (missing.length) {
  throw new Error(`Missing ${missing.join(", ")}. Add it to .env, or to GitHub's repository secrets.`);
}

// Safety: the browser can reach the UAT site (and its backend) and nothing else.
const allowed = [process.env.UAT_URL, process.env.UAT_API_URL]
  .filter(Boolean)
  .map((url) => `EXCLUDE ${new URL(url).hostname}`);

export default defineConfig({
  testDir: "./uat",
  outputDir: "./uat-results",
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 2 * 60_000,
  expect: { timeout: 30_000 },
  // No HTML report or trace: both would record the password.
  reporter: [["list"], ["./pdf-report.js", { file: "uat-screenshots.pdf" }], ["./octane-report.js"]],
  use: {
    ...devices["Desktop Chrome"],
    trace: "off",
    screenshot: "off", // the tests take their own
    launchOptions: { args: [`--host-resolver-rules=MAP * ~NOTFOUND, ${allowed.join(", ")}`] },
  },
});
