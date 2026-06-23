// One-off: screenshot the auth flow — login page → submit admin/admin →
// land on /extract → run a real extraction. Drives the REAL backend
// (uvicorn on :8000) and dev server (:3000); no stubbing. Usage:
//   node auth-shot.cjs
const { chromium } = require("@playwright/test");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });

  // 1) Login page with credentials entered.
  await page.goto("http://localhost:3000/login", { waitUntil: "networkidle" });
  await page.fill("#username", "admin");
  await page.fill("#password", "admin");
  await page.waitForTimeout(200);
  await page.screenshot({ path: "auth-1-login.png", fullPage: true });
  console.log("saved web/auth-1-login.png");

  // 2) Submit → JWT stored in localStorage → redirect to /extract.
  await Promise.all([
    page.waitForURL("**/extract", { timeout: 30_000 }),
    page.getByRole("button", { name: /Sign in/i }).click(),
  ]);

  // 3) On /extract, run a real extraction (authFetch sends the Bearer token).
  await page.locator("textarea").fill(
    "Akira Kurosawa directed Seven Samurai in Tokyo in 1954."
  );
  await page.getByRole("button", { name: /Extract/i }).click();
  await page
    .locator('[data-testid="entity-span"]')
    .first()
    .waitFor({ state: "visible", timeout: 20_000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "auth-2-extract.png", fullPage: true });
  console.log("saved web/auth-2-extract.png");

  await browser.close();
})();
