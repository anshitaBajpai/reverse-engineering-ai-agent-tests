// A Playwright reporter that sends test results to ALM Octane.
// It does nothing unless the OCTANE_ settings are filled in.
// Docs: https://admhelp.microfocus.com/octane/en/latest/Online/Content/API/test-results.htm

import path from "node:path";

const SETTINGS = [
  "OCTANE_URL",
  "OCTANE_CLIENT_ID",
  "OCTANE_CLIENT_SECRET",
  "OCTANE_SHARED_SPACE_ID",
  "OCTANE_WORKSPACE_ID",
];

// Makes text safe to put inside XML.
const xml = (text) =>
  String(text)
    .replace(/\u001b\[[0-9;]*m/g, "") // terminal colours
    .replace(/[^\t\n\r -퟿-�]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// An error message must never carry the password to Octane.
const hidePassword = (text) =>
  process.env.UAT_PASSWORD ? text.replaceAll(process.env.UAT_PASSWORD, "***") : text;

function testRun({ file, title, status, duration, started, error }) {
  const result = status === "passed" ? "Passed" : status === "skipped" ? "Skipped" : "Failed";
  const open =
    `<test_run module="/uat" package="uat" class="${xml(file)}" name="${xml(title)}" ` +
    `duration="${Math.round(duration)}" status="${result}" started="${started}">`;
  if (result !== "Failed") return `${open}</test_run>`;
  const message = hidePassword(error?.message || `Test ${status}`);
  const stack = hidePassword(error?.stack || message);
  return `${open}<error type="Error" message="${xml(message.slice(0, 500))}">${xml(stack.slice(0, 4000))}</error></test_run>`;
}

async function send(body) {
  // Accepts the address as copied from the browser, e.g. https://host/ui/?p=1001/1002
  const base = process.env.OCTANE_URL.replace(/\/(ui\b.*|\?.*)?$/, "").replace(/\/+$/, "");
  const results =
    `${base}/api/shared_spaces/${process.env.OCTANE_SHARED_SPACE_ID}` +
    `/workspaces/${process.env.OCTANE_WORKSPACE_ID}/test-results`;

  const signIn = await fetch(`${base}/authentication/sign_in`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.OCTANE_CLIENT_ID,
      client_secret: process.env.OCTANE_CLIENT_SECRET,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!signIn.ok) {
    throw new Error(`Sign-in failed (${signIn.status}). Check the client ID and secret.`);
  }
  const cookie = signIn.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

  const upload = await fetch(results, {
    method: "POST",
    headers: { "Content-Type": "application/xml", Cookie: cookie },
    body,
    signal: AbortSignal.timeout(30_000),
  });
  if (upload.status !== 202) {
    const reason = (await upload.text()).slice(0, 300);
    throw new Error(`Octane refused the results (${upload.status}). ${reason}`);
  }
  let task = await upload.json();

  // Octane processes results in the background; wait up to a minute to hear how it went.
  for (let i = 0; i < 20 && ["queued", "running"].includes(task.status); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const check = await fetch(`${results}/${task.id}`, {
      headers: { Cookie: cookie },
      signal: AbortSignal.timeout(30_000),
    });
    if (check.ok) task = await check.json();
  }
  return task;
}

export default class OctaneReport {
  results = new Map(); // one entry per test; a retry replaces the earlier try

  onTestEnd(test, result) {
    this.results.set(test.id, {
      file: path.basename(test.location.file, ".spec.js"),
      title: test.title,
      status: result.status,
      duration: result.duration,
      started: result.startTime.getTime(),
      error: result.error,
    });
  }

  async onEnd() {
    const missing = SETTINGS.filter((name) => !process.env[name]);
    if (missing.length === SETTINGS.length || !this.results.size) return; // Octane not set up
    if (missing.length) {
      console.error(`\nResults NOT sent to Octane. Missing: ${missing.join(", ")}`);
      return { status: "failed" };
    }
    const body =
      '<?xml version="1.0" encoding="UTF-8"?>\n<test_result><test_runs>\n' +
      [...this.results.values()].map(testRun).join("\n") +
      "\n</test_runs></test_result>";
    try {
      const task = await send(body);
      if (["failed", "error", "warning"].includes(task.status)) {
        throw new Error(`Octane reported "${task.status}": ${task.errorDetails || "no details"}`);
      }
      console.log(`\nSent ${this.results.size} results to Octane (status: ${task.status}).`);
    } catch (error) {
      console.error(`\nResults NOT sent to Octane. ${error.message}`);
      return { status: "failed" };
    }
  }
}
