export const API_URL = "http://127.0.0.1:8080";

export const PROJECT = {
  project_id: "demo-project",
  repo_url: "https://github.com/octo/demo",
  files_loaded: 12,
  chunks_created: 48,
  last_commit_sha: "a1b2c3d4e5f6",
};

export const QUOTA = {
  queries_used: 0,
  queries_limit: 10,
  documents_used: 0,
  documents_limit: 3,
};

/**
 * Answers every backend call. `routes` maps "METHOD /path" to a `route.fulfill`
 * options object, or to a function returning one. Returns the list of requests
 * the app made, for checking what was (or wasn't) sent.
 */
export async function mockBackend(page, routes = {}) {
  const requests = [];
  const all = {
    "GET /health": { json: { status: "ok" } },
    "GET /auth/me": { json: { username: "sam", quota: QUOTA } },
    "GET /projects": { json: [] },
    ...routes,
  };

  await page.route(`${API_URL}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const key = `${request.method()} ${pathname}`;
    requests.push({ key, body: request.postDataJSON() });

    const response = typeof all[key] === "function" ? all[key]() : all[key];
    await route.fulfill(response ?? { status: 404, json: { message: "Not found" } });
  });

  return requests;
}

/** Opens the app as an already signed-in user. */
export async function openWorkspace(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("reagent.user", JSON.stringify({ username: "sam", role: "USER" }));
  });
  await page.goto("/");
}

/** A `route.fulfill` response for a streaming endpoint, from [event, data] pairs. */
export function eventStream(events) {
  return {
    contentType: "text/event-stream",
    body: events
      .map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`)
      .join(""),
  };
}
