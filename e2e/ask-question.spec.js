import { expect, test } from "@playwright/test";
import { eventStream, mockBackend, openWorkspace, PROJECT, QUOTA } from "./support/mock-backend.js";

const withProject = { "GET /projects": { json: [PROJECT] } };
const me = (quota) => ({ json: { username: "sam", quota: { ...QUOTA, ...quota } } });

test("shows the answer with its sources and updates the quota", async ({ page }) => {
  let used = 9;
  const sources = ["### File: [demo-project] src/auth.py:12-40\ndef login(): ..."];
  const requests = await mockBackend(page, {
    ...withProject,
    "GET /auth/me": () => me({ queries_used: used }),
    "POST /query/stream": () => {
      used = 10;
      return eventStream([
        ["sources", { sources, citations: [] }],
        ["delta", { text: "Login uses " }],
        ["done", { answer: "Login uses a session cookie.", sources, citations: [] }],
      ]);
    },
  });
  await openWorkspace(page);
  // Exactly one question left, the last point at which asking is still allowed.
  await expect(page.getByText("1 of 10 questions left today.")).toBeVisible();

  await page.getByLabel("Question").fill("How does login work?");
  await page.getByRole("button", { name: "Ask agent" }).click();

  const turn = page.getByRole("listitem").filter({ hasText: "How does login work?" });
  await expect(turn.getByText("Login uses a session cookie.")).toBeVisible();
  await turn.getByText("Grounding sources (1)").click();
  await expect(turn.getByText("src/auth.py")).toBeVisible();
  await expect(page.getByLabel("Question")).toHaveValue("");

  await expect(
    page.getByText("You've used all your questions for today. The limit resets tomorrow."),
  ).toBeVisible();
  await expect(page.getByLabel("Question")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Ask agent" })).toBeDisabled();

  expect(requests.find((r) => r.key === "POST /query/stream").body).toEqual({
    question: "How does login work?",
    k: 5,
    project_ids: [PROJECT.project_id],
  });
});

test("shows the error and puts the question back when the request fails", async ({ page }) => {
  await mockBackend(page, {
    ...withProject,
    "POST /query/stream": {
      status: 429,
      json: { message: "Too many requests. Try again shortly." },
    },
  });
  await openWorkspace(page);

  await page.getByLabel("Question").fill("How does login work?");
  await page.getByRole("button", { name: "Ask agent" }).click();

  await expect(page.getByRole("status")).toContainText("Too many requests. Try again shortly.");
  await expect(page.getByLabel("Question")).toHaveValue("How does login work?");
  await expect(page.getByRole("listitem")).toHaveCount(0);
});

test("asks for a question instead of sending an empty one", async ({ page }) => {
  const requests = await mockBackend(page, withProject);
  await openWorkspace(page);

  await page.getByRole("button", { name: "Ask agent" }).click();

  await expect(page.getByRole("status")).toContainText("Write a question before asking the agent.");
  expect(requests.filter((r) => r.key === "POST /query/stream")).toHaveLength(0);
});

test("blocks questions, but not documents, when the daily limit is already used up", async ({
  page,
}) => {
  await mockBackend(page, { ...withProject, "GET /auth/me": me({ queries_used: 10 }) });
  await openWorkspace(page);

  await expect(
    page.getByText("You've used all your questions for today. The limit resets tomorrow."),
  ).toBeVisible();
  await expect(page.getByLabel("Question")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Ask agent" })).toBeDisabled();

  // Documents have their own limit.
  await expect(page.getByText("3 of 3 technical documents left today.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Generate document" })).toBeEnabled();
});
