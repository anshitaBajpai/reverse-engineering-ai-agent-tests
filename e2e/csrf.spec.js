import { expect, test } from "@playwright/test";
import { eventStream, mockBackend, openWorkspace, PROJECT } from "./support/mock-backend.js";

// The backend refuses any change that doesn't repeat its XSRF-TOKEN cookie in a header.
const DELETE = `DELETE /projects/${PROJECT.project_id}`;
const tokens = (requests, key) =>
  requests.filter((r) => r.key === key).map((r) => r.headers["x-xsrf-token"]);

test.beforeEach(async ({ context, baseURL }) => {
  // Encoded in the cookie; the header must carry the decoded value, "token=1".
  await context.addCookies([{ name: "XSRF-TOKEN", value: "token%3D1", url: baseURL }]);
});

test("sends the CSRF token when removing a repository, but not when reading", async ({ page }) => {
  const requests = await mockBackend(page, {
    "GET /projects": { json: [PROJECT] },
    [DELETE]: { json: { message: "Project removed." } },
  });
  await openWorkspace(page);

  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Remove project" }).click();
  await expect(page.getByRole("status")).toContainText("Project removed.");

  expect(tokens(requests, DELETE)).toEqual(["token=1"]);
  const reads = tokens(requests, "GET /projects");
  expect(reads.length).toBeGreaterThan(0);
  expect(reads.every((token) => token === undefined)).toBe(true);
});

test("sends the CSRF token when asking a question", async ({ page }) => {
  const requests = await mockBackend(page, {
    "GET /projects": { json: [PROJECT] },
    "POST /query/stream": eventStream([["done", { answer: "It uses a cookie.", sources: [] }]]),
  });
  await openWorkspace(page);

  await page.getByLabel("Question").fill("How does login work?");
  await page.getByRole("button", { name: "Ask agent" }).click();
  await expect(page.getByText("It uses a cookie.")).toBeVisible();

  expect(tokens(requests, "POST /query/stream")).toEqual(["token=1"]);
});
