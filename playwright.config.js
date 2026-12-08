import { defineConfig, devices } from "@playwright/test";
import { frontendDir } from "./app-dir.js";

// Not 5173, so tests can run while you use the app's own dev server.
const baseURL = "http://127.0.0.1:5199";

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    trace: "retain-on-failure",
    // A picture of the screen at the end of every test, shown in the report.
    screenshot: "on",
    launchOptions: {
      // Safety: the test browser can only reach this computer, so no test can
      // touch the live site, even by mistake.
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"],
    },
  },
  webServer: {
    command: "npx vite --host 127.0.0.1 --port 5199 --strictPort",
    cwd: frontendDir,
    url: baseURL,
    reuseExistingServer: false,
    // Overrides any .env file in the app that points at the live API.
    env: { VITE_API_BASE_URL: "http://127.0.0.1:8080" },
  },
});
