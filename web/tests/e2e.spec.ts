import { test, expect, Route } from "@playwright/test";

// Playwright smoke tests. The autograder's `frontend` job runs WITHOUT a
// backend (no Neo4j/Weaviate/api services), so each spec stubs the API
// endpoints with `page.route` and asserts that the typed responses render
// through the generated client + pages. Full end-to-end against a live
// Compose stack runs locally and in the Integration `stack` job.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization",
};

// The `**/extract` glob also matches the page navigation to
// localhost:3000/extract, so only the POST API call is fulfilled; the GET
// document request continues to Next. Cross-origin POSTs (page :3000, api
// :8000) trigger a CORS preflight — answer OPTIONS with the CORS headers.
function fulfillJson(route: Route, body: unknown) {
  const method = route.request().method();
  if (method === "OPTIONS") {
    return route.fulfill({ status: 204, headers: CORS });
  }
  if (method !== "POST") {
    return route.continue();
  }
  return route.fulfill({
    status: 200,
    headers: { "Content-Type": "application/json", ...CORS },
    body: JSON.stringify(body),
  });
}

test("/ landing page lists three demo links", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Extract entities/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /knowledge graph/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /RAG/i })).toBeVisible();
});

test("/extract renders entity spans for a known input", async ({ page }) => {
  await page.route("**/extract", (route) =>
    fulfillJson(route, {
      entities: [
        { text: "Akira Kurosawa", label: "PERSON", start: 0, end: 14 },
        { text: "Seven Samurai", label: "WORK_OF_ART", start: 24, end: 37 },
        { text: "1954", label: "DATE", start: 41, end: 45 },
      ],
    })
  );
  await page.goto("/extract");
  await page.locator("textarea").fill("Akira Kurosawa directed Seven Samurai in 1954.");
  await page.getByRole("button", { name: /Extract/i }).click();
  await expect(page.locator('[data-testid="entity-span"]').first()).toBeVisible({ timeout: 10_000 });
});

test("/kg renders rows for a seeded question", async ({ page }) => {
  await page.route("**/kg/query", (route) =>
    fulfillJson(route, {
      cypher:
        "MATCH (r:Recipe)-[:FROM_REGION]->(:Region {name: 'Sichuan'}) RETURN r.name AS recipe",
      rows: [{ recipe: "Mapo Tofu" }, { recipe: "Kung Pao Chicken" }],
      count: 2,
    })
  );
  await page.goto("/kg");
  await page.locator("input").fill("Find Sichuan recipes");
  await page.getByRole("button", { name: /Ask/i }).click();
  await expect(page.locator('[data-testid="kg-row"]').first()).toBeVisible({ timeout: 10_000 });
});

test("/rag renders a cited answer", async ({ page }) => {
  // The /rag page consumes an SSE stream: incremental `token` events
  // followed by a final payload carrying the answer + citations.
  const sse =
    'data: {"token": "Mince the ginger finely "}\n\n' +
    'data: {"token": "before stir-frying [1]."}\n\n' +
    'data: {"answer": "Mince the ginger finely before stir-frying [1].", ' +
    '"citations": [{"chunk_id": 1, "score": 0.91}], "confidence": 0.91}\n\n';
  await page.route("**/rag/answer", (route) => {
    const method = route.request().method();
    if (method === "OPTIONS") {
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (method !== "POST") {
      return route.continue();
    }
    return route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream", ...CORS },
      body: sse,
    });
  });
  await page.goto("/rag");
  await page.locator("input").fill("How do I prep ginger for stir-fry?");
  await page.getByRole("button", { name: /Ask/i }).click();
  await expect(page.locator('[data-testid="citation-marker"]').first()).toBeVisible({ timeout: 30_000 });
});
