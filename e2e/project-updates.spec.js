import { expect, test } from "@playwright/test";
import { eventStream, mockBackend, openWorkspace, PROJECT } from "./support/mock-backend.js";

const STATUS = `GET /projects/${PROJECT.project_id}/status`;
const REFRESH = `POST /projects/${PROJECT.project_id}/refresh`;
const withProject = { "GET /projects": { json: [PROJECT] } };

const status = (hasNewCommits) => ({
  json: {
    github: {
      has_new_commits: hasNewCommits,
      default_branch: "main",
      open_pr_count: 2,
      current_commit_sha: "f9e8d7c6b5a4",
    },
  },
});

test("says the repository is up to date", async ({ page }) => {
  await mockBackend(page, { ...withProject, [STATUS]: status(false) });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Check updates" }).click();

  await expect(page.getByText("Project is up to date")).toBeVisible();
  await expect(page.getByText("Branch main · 2 open pull requests · latest f9e8d7c")).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh index" })).toHaveCount(0);
});

test("refreshes the index when there are new commits", async ({ page }) => {
  const requests = await mockBackend(page, {
    ...withProject,
    [STATUS]: status(true),
    [REFRESH]: { json: { message: "Project refreshed." } },
  });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Check updates" }).click();
  await expect(page.getByText("New commits found")).toBeVisible();
  await page.getByRole("button", { name: "Refresh index" }).click();

  await expect(page.getByRole("status")).toContainText("Project refreshed.");
  await expect(page.getByText("New commits found")).toHaveCount(0);
  expect(requests.filter((r) => r.key === REFRESH)).toHaveLength(1);
});

test("shows the error when checking for updates fails", async ({ page }) => {
  await mockBackend(page, {
    ...withProject,
    [STATUS]: { status: 502, json: { message: "GitHub is not responding." } },
  });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Check updates" }).click();

  await expect(page.getByRole("status")).toContainText("GitHub is not responding.");
});

test("switches repository and clears the old conversation", async ({ page }) => {
  const other = { ...PROJECT, project_id: "other", repo_url: "https://github.com/octo/other", files_loaded: 7 };
  await mockBackend(page, {
    "GET /projects": { json: [PROJECT, other] },
    "POST /query/stream": eventStream([["done", { answer: "An answer about demo.", sources: [] }]]),
  });
  await openWorkspace(page);
  await page.getByLabel("Question").fill("What is this?");
  await page.getByRole("button", { name: "Ask agent" }).click();
  await expect(page.getByText("An answer about demo.")).toBeVisible();

  await page.getByRole("button", { name: PROJECT.repo_url }).click();
  await page.getByRole("option", { name: /octo\/other/ }).click();

  await expect(page.getByRole("button", { name: other.repo_url })).toBeVisible();
  await expect(page.getByText("7 files", { exact: true })).toBeVisible();
  await expect(page.getByText("An answer about demo.")).toHaveCount(0);
});
