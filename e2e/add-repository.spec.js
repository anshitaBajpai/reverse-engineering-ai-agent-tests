import { expect, test } from "@playwright/test";
import { mockBackend, openWorkspace, PROJECT } from "./support/mock-backend.js";

const PENDING = { json: { job_id: "job-1", status: "PENDING" } };

test("indexes a repository and makes it the active project", async ({ page }) => {
  let indexed = false;
  const requests = await mockBackend(page, {
    "GET /projects": () => ({ json: indexed ? [PROJECT] : [] }),
    "POST /ingest/async": PENDING,
    "GET /jobs/job-1": () => {
      indexed = true;
      return {
        json: {
          job_id: "job-1",
          status: "SUCCEEDED",
          result: { project_id: PROJECT.project_id, files_loaded: 12, chunks_created: 48 },
        },
      };
    },
  });
  await openWorkspace(page);
  const url = page.getByLabel("Repository URL");

  await url.fill(PROJECT.repo_url);
  await page.getByRole("button", { name: "Ingest repository" }).click();

  await expect(page.getByRole("button", { name: "Indexing…" })).toBeDisabled();
  await expect(page.getByText("Preparing analysis job…")).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "Repository ready: 12 files and 48 code chunks indexed.",
  );
  await expect(page.getByRole("button", { name: PROJECT.repo_url })).toBeVisible();
  await expect(url).toHaveValue("");
  expect(requests.find((r) => r.key === "POST /ingest/async").body).toEqual({
    repo_url: PROJECT.repo_url,
  });
});

test("shows why indexing failed and keeps the URL for another try", async ({ page }) => {
  await mockBackend(page, {
    "POST /ingest/async": PENDING,
    "GET /jobs/job-1": {
      json: { job_id: "job-1", status: "FAILED", error: "Repository not found." },
    },
  });
  await openWorkspace(page);
  const url = page.getByLabel("Repository URL");

  await url.fill(PROJECT.repo_url);
  await page.getByRole("button", { name: "Ingest repository" }).click();

  await expect(page.getByRole("status")).toContainText("Repository not found.");
  await expect(url).toHaveValue(PROJECT.repo_url);
  await expect(page.getByRole("button", { name: "No projects indexed yet" })).toBeVisible();
});

test("asks for a URL instead of indexing an empty one", async ({ page }) => {
  const requests = await mockBackend(page);
  await openWorkspace(page);

  await page.getByRole("button", { name: "Ingest repository" }).click();

  await expect(page.getByRole("status")).toContainText("Enter a GitHub repository URL first.");
  expect(requests.filter((r) => r.key === "POST /ingest/async")).toHaveLength(0);
});
