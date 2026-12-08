import { expect, test } from "@playwright/test";

const API_URL = "http://127.0.0.1:8080";

test("sign-in page footnote says 'chunk it'", async ({ page }) => {
  await page.route(`${API_URL}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/health") {
      await route.fulfill({ json: { status: "ok" } });
      return;
    }
    await route.fulfill({ status: 401, json: { message: "Not signed in." } });
  });
  await page.goto("/");

  await expect(
    page.getByText("Clone a GitHub repo · chunk it · ask how it works"),
  ).toBeVisible();
  await expect(page.getByText("split it and")).toHaveCount(0);
});
