import { expect, test } from "@playwright/test";
import { mockBackend, openWorkspace } from "./support/mock-backend.js";

const signInButton = (page) => page.getByRole("button", { name: "Sign in" });
const sent = (requests, key) => requests.filter((r) => r.key === key);

async function openAccountMenu(page, item) {
  await page.getByRole("button", { name: "Account menu for Sam" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test("signs out and returns to the sign-in page", async ({ page }) => {
  const requests = await mockBackend(page, { "POST /auth/logout": { json: {} } });
  await openWorkspace(page);

  await openAccountMenu(page, "Sign out");

  await expect(signInButton(page)).toBeVisible();
  await expect.poll(() => sent(requests, "POST /auth/logout").length).toBe(1);
});

test("deletes the account after confirmation", async ({ page }) => {
  const requests = await mockBackend(page, { "DELETE /auth/account": { json: {} } });
  await openWorkspace(page);

  await openAccountMenu(page, "Delete account");
  const dialog = page.getByRole("alertdialog", { name: "Delete your account?" });
  await dialog.getByRole("button", { name: "Delete account" }).click();

  await expect(signInButton(page)).toBeVisible();
  expect(sent(requests, "DELETE /auth/account")).toHaveLength(1);
});

test("keeps the account when deletion is cancelled", async ({ page }) => {
  const requests = await mockBackend(page);
  await openWorkspace(page);

  await openAccountMenu(page, "Delete account");
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Account menu for Sam" })).toBeVisible();
  expect(sent(requests, "DELETE /auth/account")).toHaveLength(0);
});

test("stays signed in and shows the error when account deletion fails", async ({ page }) => {
  await mockBackend(page, {
    "DELETE /auth/account": { status: 500, json: { message: "Could not delete the account." } },
  });
  await openWorkspace(page);

  await openAccountMenu(page, "Delete account");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete account" }).click();

  await expect(page.getByRole("status")).toContainText("Could not delete the account.");
  await expect(page.getByRole("button", { name: "Account menu for Sam" })).toBeVisible();
});

test("returns to sign-in when the session has expired", async ({ page }) => {
  await mockBackend(page, { "GET /auth/me": { status: 401, json: {} } });
  await openWorkspace(page);

  await expect(signInButton(page)).toBeVisible();
});

test("shows and hides the password", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/");
  const password = page.locator('input[autocomplete="current-password"]');
  await password.fill("my-secret-password");
  await expect(password).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");

  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
});

test("blocks sign-in while the backend is offline", async ({ page }) => {
  await mockBackend(page, { "GET /health": { status: 503, json: {} } });
  await page.goto("/");

  await expect(page.getByText("The backend looks offline")).toBeVisible();
  await expect(signInButton(page)).toBeDisabled();
});
