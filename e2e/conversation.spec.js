import { expect, test } from "@playwright/test";
import { eventStream, mockBackend, openWorkspace, PROJECT } from "./support/mock-backend.js";

const withProject = { "GET /projects": { json: [PROJECT] } };
const SOURCE = "### File: [demo-project] src/auth.py:12-40\ndef login(): ...";
const answer = (text, citations = []) =>
  eventStream([["done", { answer: text, sources: citations.length ? [SOURCE] : [], citations }]]);

async function ask(page, question) {
  await page.getByLabel("Question").fill(question);
  await page.getByRole("button", { name: "Ask agent" }).click();
}

test("keeps earlier questions when asking a follow-up", async ({ page }) => {
  let count = 0;
  await mockBackend(page, {
    ...withProject,
    "POST /query/stream": () => answer(`Answer number ${(count += 1)}.`),
  });
  await openWorkspace(page);

  await ask(page, "First question?");
  await expect(page.getByText("Answer number 1.")).toBeVisible();
  await ask(page, "Second question?");

  await expect(page.getByText("Answer number 2.")).toBeVisible();
  await expect(page.getByText("First question?")).toBeVisible();
  await expect(page.getByText("Answer number 1.")).toBeVisible();
});

test("starts a new conversation", async ({ page }) => {
  await mockBackend(page, { ...withProject, "POST /query/stream": answer("An old answer.") });
  await openWorkspace(page);
  await ask(page, "Old question?");
  await expect(page.getByText("An old answer.")).toBeVisible();

  await page.getByRole("button", { name: "New conversation" }).click();

  await expect(page.getByText("An old answer.")).toHaveCount(0);
  await expect(page.getByText("Old question?")).toHaveCount(0);
});

test("sends the question with Ctrl+Enter", async ({ page }) => {
  await mockBackend(page, { ...withProject, "POST /query/stream": answer("Sent by keyboard.") });
  await openWorkspace(page);

  await page.getByLabel("Question").fill("Does the shortcut work?");
  await page.getByLabel("Question").press("Control+Enter");

  await expect(page.getByText("Sent by keyboard.")).toBeVisible();
});

test("links a source to its lines on GitHub", async ({ page }) => {
  const url = "https://github.com/octo/demo/blob/a1b2c3d/src/auth.py#L12-L40";
  await mockBackend(page, {
    ...withProject,
    "POST /query/stream": answer("See the source.", [
      { file_path: "src/auth.py", start_line: 12, end_line: 40, url },
    ]),
  });
  await openWorkspace(page);

  await ask(page, "Where is login?");
  await page.getByText("Grounding sources (1)").click();

  await expect(page.getByRole("link", { name: /src\/auth\.py/ })).toHaveAttribute("href", url);
});

test("does not turn an unsafe source address into a link", async ({ page }) => {
  await mockBackend(page, {
    ...withProject,
    "POST /query/stream": answer("See the source.", [
      { file_path: "src/auth.py", url: "javascript:alert(1)" },
    ]),
  });
  await openWorkspace(page);

  await ask(page, "Where is login?");
  await page.getByText("Grounding sources (1)").click();

  await expect(page.getByText("src/auth.py")).toBeVisible();
  await expect(page.getByRole("link", { name: /src\/auth\.py/ })).toHaveCount(0);
});
