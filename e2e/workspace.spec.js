import { expect, test } from "@playwright/test";
import { mockBackend, openWorkspace, PROJECT } from "./support/mock-backend.js";

const OTHER = { ...PROJECT, project_id: "other", repo_url: "https://github.com/octo/other" };

test("shows the active repository's files, chunks and commit", async ({ page }) => {
  await mockBackend(page, { "GET /projects": { json: [PROJECT] } });
  await openWorkspace(page);

  await expect(page.getByRole("button", { name: PROJECT.repo_url })).toBeVisible();
  await expect(page.getByText("12 files", { exact: true })).toBeVisible();
  await expect(page.getByText("48 chunks", { exact: true })).toBeVisible();
  // Shows the short commit, with the full one on hover.
  await expect(page.getByText("commit a1b2c3d")).toHaveAttribute("title", PROJECT.last_commit_sha);
});

test("has nothing to pick, check or remove before a repository is added", async ({ page }) => {
  await mockBackend(page);
  await openWorkspace(page);

  await expect(page.getByRole("button", { name: "No projects indexed yet" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Check updates" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Remove", exact: true })).toBeDisabled();
});

test("closes the repository list when clicking elsewhere", async ({ page }) => {
  await mockBackend(page, { "GET /projects": { json: [PROJECT, OTHER] } });
  await openWorkspace(page);

  await page.getByRole("button", { name: PROJECT.repo_url }).click();
  await expect(page.getByRole("listbox", { name: "Projects" })).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(2);

  await page.getByRole("heading", { name: "Understand any codebase." }).click();

  await expect(page.getByRole("listbox", { name: "Projects" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: PROJECT.repo_url })).toBeVisible();
});

test("closes the remove dialog with Escape and keeps the repository", async ({ page }) => {
  const requests = await mockBackend(page, { "GET /projects": { json: [PROJECT] } });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Remove", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "Remove this project?" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: PROJECT.repo_url })).toBeVisible();
  expect(requests.filter((r) => r.key.startsWith("DELETE"))).toHaveLength(0);
});

test("shows the backend is offline and blocks adding repositories", async ({ page }) => {
  await mockBackend(page, { "GET /health": { status: 503, json: {} } });
  await openWorkspace(page);

  await expect(page.getByText("Backend offline")).toBeVisible();
  await expect(page.getByLabel("Repository URL")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Ingest repository" })).toBeDisabled();
});

test("shows who is signed in and closes the account menu with Escape", async ({ page }) => {
  await mockBackend(page);
  await openWorkspace(page);
  await expect(page.getByText("Backend ready")).toBeVisible();

  await page.getByRole("button", { name: "Account menu for Sam" }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toContainText("Signed in as");
  await expect(menu).toContainText("Sam");
  await expect(menu).toContainText("SA");

  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});
