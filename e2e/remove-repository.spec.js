import { expect, test } from "@playwright/test";
import { mockBackend, openWorkspace, PROJECT } from "./support/mock-backend.js";

const DELETE = `DELETE /projects/${PROJECT.project_id}`;
const deletions = (requests) => requests.filter((r) => r.key === DELETE);

test("removes the repository after confirmation", async ({ page }) => {
  let removed = false;
  const requests = await mockBackend(page, {
    "GET /projects": () => ({ json: removed ? [] : [PROJECT] }),
    [DELETE]: () => {
      removed = true;
      return { json: { message: "Project removed." } };
    },
  });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Remove", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "Remove this project?" });
  await expect(dialog).toContainText(PROJECT.repo_url);
  await dialog.getByRole("button", { name: "Remove project" }).click();

  await expect(page.getByRole("status")).toContainText("Project removed.");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "No projects indexed yet" })).toBeVisible();
  expect(deletions(requests)).toHaveLength(1);
});

test("keeps the repository when removal is cancelled", async ({ page }) => {
  const requests = await mockBackend(page, { "GET /projects": { json: [PROJECT] } });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Remove", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: PROJECT.repo_url })).toBeVisible();
  expect(deletions(requests)).toHaveLength(0);
});

test("keeps the repository and shows the error when removal fails", async ({ page }) => {
  await mockBackend(page, {
    "GET /projects": { json: [PROJECT] },
    [DELETE]: { status: 500, json: { message: "Could not remove the project." } },
  });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Remove", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Remove project" }).click();

  await expect(page.getByRole("status")).toContainText("Could not remove the project.");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: PROJECT.repo_url })).toBeVisible();
});
