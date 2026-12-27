import { expect, test } from "@playwright/test";
import { API_URL, mockBackend } from "./support/mock-backend.js";

const SIGNED_IN = { json: { username: "sam", role: "USER", expires_in_seconds: 3600 } };
const workspaceHeading = (page) => page.getByRole("heading", { name: "Understand any codebase." });

async function signIn(page, username, password = "correct-horse") {
  await page.getByLabel("Username").fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("clears the error and shows the invite code when switching to Create account", async ({
  page,
}) => {
  await mockBackend(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Username must be at least 3 characters.");
  await expect(page.getByLabel("Invite code")).toHaveCount(0);

  await page.getByRole("tab", { name: "Create account" }).click();

  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByLabel("Invite code")).toBeVisible();

  await page.getByRole("tab", { name: "Sign in" }).click();
  await expect(page.getByLabel("Invite code")).toHaveCount(0);
});

test("shows that it is working while signing in", async ({ page }) => {
  await mockBackend(page);
  let answerLogin;
  const loginAnswered = new Promise((resolve) => (answerLogin = resolve));
  await page.route(`${API_URL}/auth/login`, async (route) => {
    await loginAnswered;
    await route.fulfill(SIGNED_IN);
  });
  await page.goto("/");

  await signIn(page, "sam");

  await expect(page.getByRole("button", { name: "Working…" })).toBeDisabled();
  answerLogin();
  await expect(workspaceHeading(page)).toBeVisible();
});

test("removes spaces around the username before signing in", async ({ page }) => {
  const requests = await mockBackend(page, { "POST /auth/login": SIGNED_IN });
  await page.goto("/");

  await signIn(page, "   sam   ");

  await expect(workspaceHeading(page)).toBeVisible();
  expect(requests.find((r) => r.key === "POST /auth/login").body.username).toBe("sam");
});
