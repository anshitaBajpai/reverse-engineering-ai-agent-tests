import { expect, test } from "@playwright/test";
import { API_URL, eventStream, mockBackend, openWorkspace, PROJECT } from "./support/mock-backend.js";

const withProject = { "GET /projects": { json: [PROJECT] } };
const document = (text, sources = []) => eventStream([["done", { document: text, sources }]]);

async function generate(page) {
  await page.getByRole("button", { name: "Generate document" }).click();
}

test("lists the document's sources in their own tab", async ({ page }) => {
  await mockBackend(page, {
    ...withProject,
    "POST /document/stream": document("## Executive Summary\n\nA small app.", [
      "### File: [demo-project] src/app.py:1-20\nprint('hi')",
      "### File: [demo-project] src/db.py:5-9\nconnect()",
    ]),
  });
  await openWorkspace(page);

  await generate(page);
  await page.getByRole("button", { name: "Sources (2)" }).click();

  await expect(page.getByText("src/app.py")).toBeVisible();
  await expect(page.getByText("src/db.py")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Executive Summary" })).toHaveCount(0);

  await page.getByRole("button", { name: "Document", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Executive Summary" })).toBeVisible();
});

test("turns off the Sources tab when the document has no sources", async ({ page }) => {
  await mockBackend(page, {
    ...withProject,
    "POST /document/stream": document("## Executive Summary\n\nA small app."),
  });
  await openWorkspace(page);

  await generate(page);

  await expect(page.getByRole("heading", { name: "Executive Summary" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sources", exact: true })).toBeDisabled();
});

test("turns the Document Control section into a table", async ({ page }) => {
  const text = [
    "## Executive Summary",
    "",
    "A small app.",
    "",
    "## Document Control",
    "",
    "Explain the demo app",
    "The source files",
    "Medium",
    "",
    "## Technology Stack",
    "",
    "React.",
  ].join("\n");
  await mockBackend(page, { ...withProject, "POST /document/stream": document(text) });
  await openWorkspace(page);

  await generate(page);

  await expect(page.getByRole("columnheader", { name: "Document Purpose" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Confidence Level" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Explain the demo app" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Medium" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Technology Stack" })).toBeVisible();
});

test("shows the analysis steps and stops a document that is still being written", async ({
  page,
}) => {
  await mockBackend(page, withProject);
  // The document never arrives, so it stays in progress until stopped.
  await page.route(`${API_URL}/document/stream`, () => {});
  await openWorkspace(page);

  await generate(page);

  await expect(page.getByText("Retrieving code")).toBeVisible();
  await expect(page.getByText("Architecture and components")).toBeVisible();
  await expect(page.getByText("Writing the document")).toBeVisible();
  await expect(page.getByRole("button", { name: "Writing document…" })).toBeDisabled();

  await page.getByRole("button", { name: "Stop" }).click();

  await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Generate document" })).toBeEnabled();
});
