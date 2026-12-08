import { expect, test } from "@playwright/test";
import { mockBackend } from "./support/mock-backend.js";

const CREATED = { json: { username: "sam", role: "USER", expires_in_seconds: 3600 } };

async function openSignUp(page) {
  await page.goto("/");
  await page.getByRole("tab", { name: "Create account" }).click();
}

async function submitSignUp(page, { username, password, code = "" }) {
  await page.getByLabel("Username").fill(username);
  await page.locator('input[autocomplete="new-password"]').fill(password);
  await page.getByLabel("Invite code").fill(code);
  await page.getByRole("button", { name: "Create account" }).click();
}

const registrations = (requests) => requests.filter((r) => r.key === "POST /auth/register");

test("creates an account and opens the workspace", async ({ page }) => {
  const requests = await mockBackend(page, { "POST /auth/register": CREATED });
  await openSignUp(page);

  await submitSignUp(page, { username: "sam", password: "correct-horse", code: "invite-123" });

  await expect(page.getByRole("heading", { name: "Understand any codebase." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Account menu for Sam" })).toBeVisible();
  expect(registrations(requests).map((r) => r.body)).toEqual([
    { username: "sam", password: "correct-horse", signup_code: "invite-123" },
  ]);
});

test("shows the backend error and stays on the form when sign-up is refused", async ({ page }) => {
  await mockBackend(page, {
    "POST /auth/register": { status: 400, json: { message: "Invalid invite code." } },
  });
  await openSignUp(page);

  await submitSignUp(page, { username: "sam", password: "correct-horse", code: "wrong" });

  await expect(page.getByRole("alert")).toHaveText("Invalid invite code.");
  await expect(page.getByLabel("Invite code")).toBeVisible();
});

test("requires 3 characters for a username and 8 for a password", async ({ page }) => {
  const requests = await mockBackend(page, { "POST /auth/register": CREATED });
  await openSignUp(page);

  await submitSignUp(page, { username: "ab", password: "12345678" });
  await expect(page.getByRole("alert")).toHaveText("Username must be at least 3 characters.");

  await submitSignUp(page, { username: "abc", password: "1234567" });
  await expect(page.getByRole("alert")).toHaveText("Password must be at least 8 characters.");
  expect(registrations(requests)).toHaveLength(0);

  // Exactly at both limits, with no invite code: accepted, and no code is sent.
  await submitSignUp(page, { username: "abc", password: "12345678" });
  await expect(page.getByRole("heading", { name: "Understand any codebase." })).toBeVisible();
  expect(registrations(requests).map((r) => r.body)).toEqual([
    { username: "abc", password: "12345678" },
  ]);
});
