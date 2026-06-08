import { test, expect, type Request } from "@playwright/test";

/**
 * /play is the public jersey-QR landing page.
 * It must:
 *  - load in an anonymous (no-auth) context
 *  - never redirect to /auth, /login, or /onboarding
 *  - never call any auth endpoint while rendering
 *  - render the wordmark, hero, install button, and FAQ
 *  - not log any console errors
 *  - be listed in /sitemap.xml
 */
test.describe("/play public landing", () => {
  test("loads publicly, renders main sections, no console errors", async ({ browser }) => {
    // Fresh anonymous context — no auth state.
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

    // Track any request that looks like an auth call.
    const authRequests: string[] = [];
    const AUTH_RE =
      /\/(auth|login|logout|signup|onboarding)(\/|\?|$)|\/auth\/v1\/|gotrue|supabase\.co\/auth/i;
    page.on("request", (req: Request) => {
      const u = req.url();
      if (AUTH_RE.test(u)) authRequests.push(`${req.method()} ${u}`);
    });

    const response = await page.goto("/play", { waitUntil: "domcontentloaded" });
    expect(response?.status(), "GET /play").toBeLessThan(400);

    // No redirect to auth surfaces.
    expect(page.url()).toMatch(/\/play(\?|#|$)/);
    expect(page.url()).not.toMatch(/\/(auth|login|onboarding)/);

    // Main sections present.
    await expect(page.getByRole("heading", { name: /ILWIR SPORTS/i })).toBeVisible();
    await expect(page.getByText("IMAN.", { exact: false })).toBeVisible();
    await expect(page.locator("#play-install-btn")).toBeVisible();
    await expect(page.locator("#card-shop")).toHaveAttribute("href", "/store");
    await expect(page.locator("#card-whatsapp")).toHaveAttribute(
      "href",
      /chat\.whatsapp\.com/,
    );
    await expect(page.getByText("GOT QUESTIONS?")).toBeVisible();

    // Bottom nav hidden on /play.
    await expect(page.locator('[data-testid="bottom-nav"]')).toHaveCount(0);

    // Stats widget reaches a terminal state (no infinite spinner).
    await expect(page.locator('[data-testid="play-stats"]')).toHaveAttribute(
      "data-stats-state",
      /^(ready|partial|unavailable)$/,
      { timeout: 15_000 },
    );

    // No auth-endpoint calls were made.
    expect(
      authRequests,
      `unexpected auth requests on /play:\n${authRequests.join("\n")}`,
    ).toEqual([]);

    // Filter benign noise (favicons, third-party 4xx) but fail on real errors.
    const meaningful = consoleErrors.filter(
      (e) =>
        !/favicon|manifest|third-party|net::ERR_BLOCKED_BY_CLIENT/i.test(e),
    );
    expect(meaningful, `console errors on /play:\n${meaningful.join("\n")}`).toEqual([]);

    await context.close();
  });

  test("/play is listed in sitemap.xml", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml, "sitemap.xml should include /play").toMatch(
      /<loc>[^<]*\/play<\/loc>/,
    );
  });
});
