/**
 * Unauthenticated users must not see /admin/seo-audit, and the indexing
 * surface (robots.txt + rendered <meta name="robots">) must agree that
 * the admin area is not indexable. We verify three layers:
 *
 *   1. robots.txt Disallows /admin (or returns blanket Disallow: /).
 *   2. Anon GET /admin/seo-audit serves a noindex,nofollow meta.
 *   3. Anon is either redirected away or never sees the dashboard heading.
 */
import { test, expect, request } from "@playwright/test";

const BASE = process.env.SEO_SMOKE_BASE_URL ?? "https://ilwirsports.app";

test("robots.txt disallows /admin", async () => {
  const api = await request.newContext();
  const res = await api.get(`${BASE}/robots.txt`);
  expect(res.status(), "robots.txt status").toBe(200);
  const body = await res.text();
  const disallows = body
    .split(/\r?\n/)
    .filter((l) => /^Disallow:/i.test(l))
    .map((l) => l.replace(/^Disallow:\s*/i, "").trim());
  const blocksAdmin = disallows.some(
    (d) => d === "/" || d === "/admin" || d.startsWith("/admin/"),
  );
  expect(blocksAdmin, `robots.txt must Disallow /admin (got: ${disallows.join(", ")})`).toBe(true);
});

test("anon → /admin/seo-audit is gated, noindex, and consistent", async ({ page, context }) => {
  await context.clearCookies();

  const resp = await page.goto(`${BASE}/admin/seo-audit`, { waitUntil: "domcontentloaded" });
  expect(resp, "response").not.toBeNull();

  // Meta robots must be noindex.
  const robotsMeta =
    (await page.locator('meta[name="robots"]').first().getAttribute("content")) ?? "";
  expect(robotsMeta.toLowerCase(), "rendered meta robots").toContain("noindex");
  expect(robotsMeta.toLowerCase(), "rendered meta robots").toContain("nofollow");

  // Consistency: the raw SSR HTML must also carry noindex (no client-only
  // injection that crawlers would miss).
  const html = await resp!.text();
  expect(
    /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html),
    "SSR HTML must include noindex meta",
  ).toBe(true);

  // Dashboard content must not be reachable for anon.
  const url = page.url();
  const redirected = /\/admin\/login|\/auth|\/login/.test(url);
  const dashboardVisible = await page
    .getByRole("heading", { name: /SEO Audit Trend/i })
    .isVisible()
    .catch(() => false);
  expect(
    redirected || !dashboardVisible,
    `anon must be redirected or not see dashboard (url=${url}, visible=${dashboardVisible})`,
  ).toBe(true);
});
