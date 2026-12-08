import { expect, test } from "@playwright/test";
import { eventStream, mockBackend, openWorkspace, PROJECT, QUOTA } from "./support/mock-backend.js";

const withProject = { "GET /projects": { json: [PROJECT] } };

const DOCUMENT = "## Executive Summary\n\nThe demo app has a single login service.";
const FINISHED = eventStream([
  ["step", { name: "architecture_extraction" }],
  ["delta", { text: "## Executive Summary" }],
  ["done", { document: DOCUMENT, sources: [], citations: [] }],
]);

test("generates a document with the given title and offers it as a PDF", async ({ page }) => {
  const requests = await mockBackend(page, { ...withProject, "POST /document/stream": FINISHED });
  await openWorkspace(page);

  await page.getByPlaceholder("Optional document title").fill("Demo handbook");
  await page.getByRole("button", { name: "Generate document" }).click();

  await expect(page.getByRole("heading", { name: "Executive Summary" })).toBeVisible();
  await expect(page.getByText("The demo app has a single login service.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  expect((await download).suggestedFilename()).toBe("Demo handbook.pdf");

  expect(requests.find((r) => r.key === "POST /document/stream").body).toEqual({
    project_name: "Demo handbook",
    k: 25,
    project_ids: [PROJECT.project_id],
  });
});

test("uses the repository URL as the title when none is given", async ({ page }) => {
  const requests = await mockBackend(page, { ...withProject, "POST /document/stream": FINISHED });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Generate document" }).click();

  await expect(page.getByRole("heading", { name: "Executive Summary" })).toBeVisible();
  expect(requests.find((r) => r.key === "POST /document/stream").body.project_name).toBe(
    PROJECT.repo_url,
  );
});

test("shows the error when generation fails", async ({ page }) => {
  await mockBackend(page, {
    ...withProject,
    "POST /document/stream": eventStream([
      ["error", { message: "The model is unavailable. Try again later." }],
    ]),
  });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Generate document" }).click();

  await expect(page.getByRole("status")).toContainText(
    "The model is unavailable. Try again later.",
  );
  // No result panel is left behind: it would have a "Document" tab.
  await expect(page.getByRole("button", { name: "Document", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Generate document" })).toBeEnabled();
});

test("blocks generation once the daily limit is used up", async ({ page }) => {
  await mockBackend(page, {
    ...withProject,
    "GET /auth/me": { json: { username: "sam", quota: { ...QUOTA, documents_used: 3 } } },
  });
  await openWorkspace(page);

  await expect(
    page.getByText("You've used all your technical documents for today. The limit resets tomorrow."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Generate document" })).toBeDisabled();
});
