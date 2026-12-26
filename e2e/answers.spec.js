import { expect, test } from "@playwright/test";
import { API_URL, eventStream, mockBackend, openWorkspace, PROJECT } from "./support/mock-backend.js";

const withProject = { "GET /projects": { json: [PROJECT] } };
const SOURCE = "### File: [demo-project] src/auth.py:12-40\ndef login(): ...";
const answer = (text, sources = []) => eventStream([["done", { answer: text, sources }]]);

async function ask(page, question) {
  await page.getByLabel("Question").fill(question);
  await page.getByRole("button", { name: "Ask agent" }).click();
  return page.getByRole("listitem").filter({ hasText: question });
}

test("stops an answer that is still being written", async ({ page }) => {
  await mockBackend(page, withProject);
  // The answer never arrives, so it stays in progress until stopped.
  await page.route(`${API_URL}/query/stream`, () => {});
  await openWorkspace(page);

  const turn = await ask(page, "How does login work?");
  await expect(turn.getByText("Finding relevant code…")).toBeVisible();
  await turn.getByRole("button", { name: "Stop" }).click();

  await expect(turn.getByText("Stopped", { exact: true })).toBeVisible();
  await expect(turn.getByText("Stopped before an answer was written.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask agent" })).toBeEnabled();
});

test("keeps the part of the answer that arrived when the connection drops", async ({ page }) => {
  await mockBackend(page, {
    ...withProject,
    // Two pieces of text, then the stream ends without its final "done" event.
    "POST /query/stream": eventStream([
      ["delta", { text: "Login uses a " }],
      ["delta", { text: "session cookie" }],
    ]),
  });
  await openWorkspace(page);

  const turn = await ask(page, "How does login work?");

  await expect(turn.getByText("Login uses a session cookie")).toBeVisible();
  await expect(turn.getByText("Stopped", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "The response ended before it finished. Please try again.",
  );
  await expect(page.getByLabel("Question")).toHaveValue("How does login work?");
});

test("copies an answer to the clipboard", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockBackend(page, { ...withProject, "POST /query/stream": answer("Login uses a cookie.") });
  await openWorkspace(page);

  const turn = await ask(page, "How does login work?");
  await turn.getByRole("button", { name: "Copy" }).click();

  await expect(page.getByRole("status")).toContainText("Copied to clipboard.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Login uses a cookie.");
});

test("explains what to do when an answer cannot be copied", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: () => Promise.reject(new Error("Clipboard blocked")),
    });
  });
  await mockBackend(page, { ...withProject, "POST /query/stream": answer("Login uses a cookie.") });
  await openWorkspace(page);

  const turn = await ask(page, "How does login work?");
  await turn.getByRole("button", { name: "Copy" }).click();

  await expect(page.getByRole("status")).toContainText(
    "Could not copy the answer. Select the text and copy it manually.",
  );
});

test("shows tables and code blocks in an answer", async ({ page }) => {
  const text = [
    "| Setting | Default |",
    "| --- | --- |",
    "| timeout | 30s |",
    "",
    "```js",
    "const retries = 3;",
    "```",
  ].join("\n");
  await mockBackend(page, { ...withProject, "POST /query/stream": answer(text) });
  await openWorkspace(page);

  const turn = await ask(page, "What are the settings?");

  await expect(turn.getByRole("columnheader", { name: "Setting" })).toBeVisible();
  await expect(turn.getByRole("cell", { name: "30s" })).toBeVisible();
  await expect(turn.locator("pre code")).toHaveText("const retries = 3;");
});

test("reads the file and lines from a source that has no citation", async ({ page }) => {
  await mockBackend(page, {
    ...withProject,
    "POST /query/stream": answer("See the login function.", [SOURCE]),
  });
  await openWorkspace(page);

  const turn = await ask(page, "Where is login?");
  await turn.getByText("Grounding sources (1)").click();

  await expect(turn.getByText("src/auth.py")).toBeVisible();
  await expect(turn.getByText(":12–40")).toBeVisible();
  await expect(turn.getByRole("link")).toHaveCount(0);

  await turn.getByText("Show code").click();
  await expect(turn.getByText("def login(): ...")).toBeVisible();
});
