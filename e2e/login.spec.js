import { expect, test } from "@playwright/test";

const API_URL = "http://127.0.0.1:8080";

function passwordInput(page) {
  return page.locator('input[autocomplete="current-password"]');
}

async function mockBackend(page, loginResponse) {
  await page.route(`${API_URL}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());

    if (pathname === "/health") {
      await route.fulfill({ json: { status: "ok" } });
      return;
    }

    if (pathname === "/auth/login") {
      await route.fulfill({
        status: loginResponse.status,
        json: loginResponse.body,
      });
      return;
    }

    if (pathname === "/auth/me") {
      await route.fulfill({
        json: {
          username: "sam",
          quota: { queries_used: 0, queries_limit: 10 },
        },
      });
      return;
    }

    if (pathname === "/projects") {
      await route.fulfill({ json: [] });
      return;
    }

    await route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

test("signs in and opens the workspace on successful login", async ({ page }) => {
  await mockBackend(page, {
    status: 200,
    body: { username: "sam", role: "USER", expires_in_seconds: 3600 },
  });
  await page.goto("/");

  await page.getByLabel("Username").fill("sam");
  await passwordInput(page).fill("correct-horse-battery");

  const loginRequest = page.waitForRequest(
    (request) =>
      request.url() === `${API_URL}/auth/login` && request.method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in" }).click();
  const request = await loginRequest;

  expect(request.postDataJSON()).toEqual({
    username: "sam",
    password: "correct-horse-battery",
  });
  await expect(
    page.getByRole("heading", { name: "Understand any codebase." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Account menu for Sam" }),
  ).toBeVisible();
});

test("shows the backend error for an invalid password", async ({ page }) => {
  await mockBackend(page, {
    status: 401,
    body: { message: "Invalid username or password." },
  });
  await page.goto("/");

  await page.getByLabel("Username").fill("sam");
  await passwordInput(page).fill("incorrect-password");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "Invalid username or password.",
  );
  await expect(page.getByLabel("Username")).toBeVisible();
});

test("shows validation errors when login fields are empty", async ({ page }) => {
  await mockBackend(page, {
    status: 200,
    body: { username: "sam", role: "USER" },
  });
  let loginRequests = 0;
  page.on("request", (request) => {
    if (request.url() === `${API_URL}/auth/login`) loginRequests += 1;
  });
  await page.goto("/");

  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Username must be at least 3 characters.",
  );
  expect(loginRequests).toBe(0);

  await page.getByLabel("Username").fill("sam");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Password must be at least 8 characters.",
  );
  expect(loginRequests).toBe(0);
});

test(
  "shows validation messages for short usernames and passwords",
  async ({ page }) => {
    await mockBackend(page, {
      status: 200,
      body: { username: "sam", role: "USER" },
    });
    await page.goto("/");

    await page.getByLabel("Username").fill("sam");
    await passwordInput(page).fill("short");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Password must be at least 8 characters.",
    );

    await page.getByLabel("Username").fill("ab");
    await passwordInput(page).fill("long-enough-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Username must be at least 3 characters.",
    );
  },
);
