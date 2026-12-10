// One user's journey on the real UAT site. Each step needs the one before it.
// Written by a person; the test-writing tool never changes this folder.

import { expect, test } from "@playwright/test";

const { UAT_URL, UAT_USERNAME, UAT_PASSWORD } = process.env;
// A public repository that this test adds and then removes. UAT_REPO_URL in .env overrides it.
const REPO_URL = process.env.UAT_REPO_URL || "https://github.com/anshitaBajpai/Netflix_GPT";

const repoName = new URL(REPO_URL).pathname.replace(/^\/|\/$|\.git$/g, "");
const REPO = new RegExp(
  `${repoName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\.git)?(?![\\w-]|\\.\\w)`,
  "i",
);

test.describe.configure({ mode: "serial" });

let page;
let needsCleanup = false;

const picker = () => page.locator('button[aria-haspopup="listbox"]');

/** Waits for `success`, but fails straight away if the app shows an error instead. */
async function waitFor(success, timeout = 30_000) {
  const error = page.locator(".notice.error");
  await expect(success.or(error).first()).toBeVisible({ timeout });
  if (await error.isVisible()) {
    throw new Error(`The app showed an error: ${await error.innerText()}`);
  }
}

async function selectRepository() {
  await expect(picker()).toBeEnabled();
  if (!REPO.test(await picker().innerText())) {
    await picker().click();
    await page.getByRole("option", { name: REPO }).click();
  }
  await expect(picker()).toHaveText(REPO);
}

async function removeRepository() {
  await selectRepository();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "Remove this project?" });
  // Never confirm unless the box names the test repository.
  await expect(dialog).toContainText(REPO);
  await dialog.getByRole("button", { name: "Remove project" }).click();
  await expect(dialog).toBeHidden({ timeout: 60_000 });
  await waitFor(page.locator(".notice.success"));
  await expect(picker()).not.toHaveText(REPO);
  needsCleanup = false;
}

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
});

test.afterEach(async ({}, testInfo) => {
  const file = testInfo.outputPath("screen.png");
  await page.screenshot({ path: file });
  await testInfo.attach("screenshot", { path: file, contentType: "image/png" });
});

// If a step failed after the repository was added, still remove it.
test.afterAll(async () => {
  if (needsCleanup) {
    try {
      await page.reload();
      await removeRepository();
      console.log("Cleanup: removed the test repository.");
    } catch {
      console.warn(`Cleanup failed. Remove ${REPO_URL} from the test account by hand.`);
    }
  }
  await page.close();
});

test("signs in", async () => {
  test.setTimeout(6 * 60_000);
  const WAKE_UP = 3 * 60_000; // a sleeping server can take a few minutes to start

  // The page checks the backend's /health when it opens, then every 15 seconds.
  // Wait for one good answer, or fail fast if the backend's address is blocked.
  let timer;
  const backendReady = new Promise((resolve, reject) => {
    page.on("response", (response) => {
      if (new URL(response.url()).pathname === "/health" && response.ok()) resolve();
    });
    page.on("requestfailed", (request) => {
      const fromApp = ["fetch", "xhr"].includes(request.resourceType());
      if (fromApp && request.failure()?.errorText.includes("ERR_NAME_NOT_RESOLVED")) {
        reject(
          new Error(
            `The site tried to reach ${new URL(request.url()).origin}, which is blocked or doesn't exist. ` +
              "If that is your UAT backend, add UAT_API_URL=<that address> to .env.",
          ),
        );
      }
    });
    timer = setTimeout(
      () => reject(new Error(`The backend didn't answer within ${WAKE_UP / 60_000} minutes.`)),
      WAKE_UP,
    );
  });
  backendReady.catch(() => {}); // it is awaited below

  await page.goto(UAT_URL);
  try {
    await backendReady;
  } finally {
    clearTimeout(timer);
  }

  await page.getByLabel("Username").fill(UAT_USERNAME);
  await page.locator('input[autocomplete="current-password"]').fill(UAT_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  // Signing in can be slow too; a wrong password shows an error straight away.
  await waitFor(page.getByRole("button", { name: /Account menu for/ }), 2 * 60_000);
});

test("adds a repository", async () => {
  test.setTimeout(7 * 60_000); // indexing runs in the background and can be slow

  await page.getByLabel("Repository URL").fill(REPO_URL);
  needsCleanup = true;
  await page.getByRole("button", { name: "Ingest repository" }).click();

  await waitFor(page.locator(".notice.success", { hasText: "Repository ready" }), 6 * 60_000);
  await selectRepository();
});

test("asks a question and gets an answer with sources", async () => {
  test.setTimeout(4 * 60_000);
  const question = "What does this repository do?";

  await selectRepository();
  await page.getByLabel("Question").fill(question);
  await page.getByRole("button", { name: "Ask agent" }).click();

  // The wording differs every time, so check that an answer and its sources arrive.
  const turn = page.locator("li.turn", { hasText: question });
  await waitFor(turn.getByRole("button", { name: "Copy" }), 3 * 60_000);
  await expect(turn.locator(".stream-status.stopped")).toHaveCount(0);
  await expect(turn.getByText(/Grounding sources \(\d+\)/)).toBeVisible();
});

test("generates a document", async () => {
  test.setTimeout(10 * 60_000);

  await selectRepository();
  await page.getByPlaceholder("Optional document title").fill("UAT test document");
  await page.getByRole("button", { name: "Generate document" }).click();

  const result = page.locator("section.result-panel");
  await waitFor(result.getByRole("button", { name: "Download PDF" }), 9 * 60_000);
  await expect(result.locator(".stream-status.stopped")).toHaveCount(0);
  await expect(result.locator(".markdown")).not.toBeEmpty();
});

test("removes the repository", async () => {
  await removeRepository();
});
