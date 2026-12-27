import { expect, test } from "@playwright/test";
import { API_URL, mockBackend, openWorkspace, PROJECT } from "./support/mock-backend.js";

const INGEST = "POST /ingest/async";

async function ingest(page, url = PROJECT.repo_url) {
  await page.getByLabel("Repository URL").fill(url);
  await page.getByRole("button", { name: "Ingest repository" }).click();
}

test("explains when the backend cannot be reached", async ({ page }) => {
  await mockBackend(page);
  await page.route(`${API_URL}/ingest/async`, (route) => route.abort("connectionrefused"));
  await openWorkspace(page);

  await ingest(page);

  await expect(page.getByRole("status")).toContainText(
    `Cannot reach backend at ${API_URL}. Start the backend and try again.`,
  );
});

test("shows the server's own words when its error is not JSON", async ({ page }) => {
  await mockBackend(page, {
    [INGEST]: { status: 500, contentType: "text/plain", body: "Internal explosion" },
  });
  await openWorkspace(page);

  await ingest(page);

  await expect(page.getByRole("status")).toContainText("Server returned 500: Internal explosion");
});

test("lists the fields the backend rejected", async ({ page }) => {
  await mockBackend(page, {
    [INGEST]: { status: 400, json: { fields: { repo_url: "must be a GitHub URL" } } },
  });
  await openWorkspace(page);

  await ingest(page, "https://example.com/not-github");

  await expect(page.getByRole("status")).toContainText("repo_url: must be a GitHub URL");
});

test("reports an indexing job that ends in an unexpected state", async ({ page }) => {
  await mockBackend(page, { [INGEST]: { json: { job_id: "job-1", status: "CANCELLED" } } });
  await openWorkspace(page);

  await ingest(page);

  await expect(page.getByRole("status")).toContainText(
    "Repository ingestion ended with status CANCELLED.",
  );
});

test("removes spaces around the repository URL before sending it", async ({ page }) => {
  const requests = await mockBackend(page, {
    [INGEST]: { json: { job_id: "job-1", status: "FAILED", error: "Repository not found." } },
  });
  await openWorkspace(page);

  await ingest(page, `   ${PROJECT.repo_url}   `);

  await expect(page.getByRole("status")).toContainText("Repository not found.");
  expect(requests.find((r) => r.key === INGEST).body).toEqual({ repo_url: PROJECT.repo_url });
});

test("shows a permission error without signing the user out", async ({ page }) => {
  await mockBackend(page, {
    "GET /projects": { json: [PROJECT] },
    [`GET /projects/${PROJECT.project_id}/status`]: { status: 403, json: {} },
  });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Check updates" }).click();

  await expect(page.getByRole("status")).toContainText("You do not have access to this resource.");
  await expect(page.getByRole("button", { name: "Account menu for Sam" })).toBeVisible();
});

test("closes a message when it is dismissed", async ({ page }) => {
  await mockBackend(page);
  await openWorkspace(page);
  await page.getByRole("button", { name: "Ingest repository" }).click();
  await expect(page.getByRole("status")).toContainText("Enter a GitHub repository URL first.");

  await page.getByRole("button", { name: "Dismiss notification" }).click();

  await expect(page.getByRole("status")).toHaveCount(0);
});
