import { expect, test } from "@playwright/test";
import { mockBackend, openWorkspace, PROJECT } from "../support/mock-backend.js";

const HINT = "Add a repository above to get started.";

// Both tool cards are forms; pick one by its heading.
function card(page, heading) {
  return page.locator("form").filter({ has: page.getByRole("heading", { name: heading }) });
}

test("tells the user to add a repository and locks the document title", async ({ page }) => {
  await mockBackend(page);
  await openWorkspace(page);

  // The quota line shows the title is not locked just because the daily limit is used up.
  await expect(page.getByText("3 of 3 technical documents left today.")).toBeVisible();

  await expect(card(page, "Ask the codebase").getByText(HINT)).toBeVisible();
  await expect(card(page, "Generate a technical document").getByText(HINT)).toBeVisible();
  await expect(page.getByPlaceholder("Optional document title")).toBeDisabled();
});

test("drops the hint and unlocks the document title once a repository exists", async ({ page }) => {
  await mockBackend(page, { "GET /projects": { json: [PROJECT] } });
  await openWorkspace(page);

  // An enabled button shows the repository has loaded.
  await expect(page.getByRole("button", { name: "Generate document" })).toBeEnabled();

  await expect(page.getByPlaceholder("Optional document title")).toBeEnabled();
  await expect(page.getByText(HINT)).toHaveCount(0);
});

test("does not allow asking or generating before a repository is added", async ({ page }) => {
  await mockBackend(page);
  await openWorkspace(page);

  // The quota lines show that the account has loaded and no daily limit is used up.
  await expect(page.getByText("10 of 10 questions left today.")).toBeVisible();
  await expect(page.getByText("3 of 3 technical documents left today.")).toBeVisible();
  await expect(page.getByRole("button", { name: "No projects indexed yet" })).toBeVisible();

  await expect(page.getByRole("button", { name: "Ask agent" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Generate document" })).toBeDisabled();
});
