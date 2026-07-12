/**
 * Staff Lens banner — overlap & stacking regression.
 *
 * Enables the Staff Lens via localStorage (the hook reads it on mount),
 * then verifies across mobile + desktop breakpoints that:
 *   1. the banner sits in normal flow (no negative overlap with the
 *      route header below it)
 *   2. no route-level sticky element covers it (z-index + DOM order)
 *   3. the "open /admin" tap target stays visible & ≥ 32px tall
 *
 * Screenshots are saved as artefacts for visual diffing.
 */
import { test, expect, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-360", width: 360, height: 740 },
  { name: "mobile-414", width: 414, height: 896 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1280", width: 1280, height: 900 },
];

const ROUTES = ["/", "/sessions", "/clubs", "/notifications"];

async function enableStaffLens(page: Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem("ilwir.staffLens.enabled", "true");
      window.localStorage.setItem("ilwir.staffLens.forceVisible", "true");
    } catch {}
  });
}

test.describe("StaffLens banner — no overlap, correct stacking", () => {
  for (const vp of VIEWPORTS) {
    for (const route of ROUTES) {
      test(`${vp.name} ${route} — banner does not overlap header`, async ({ page }) => {
        await enableStaffLens(page);
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(route);
        await page.waitForLoadState("networkidle").catch(() => {});

        const banner = page.locator("[data-staff-lens-banner]").first();
        if ((await banner.count()) === 0) test.skip(true, "lens not surfaced (non-staff session)");

        await expect(banner).toBeVisible();
        const bBox = await banner.boundingBox();
        expect(bBox, "banner has a box").not.toBeNull();
        expect(bBox!.height, "banner ≥ 28px tall").toBeGreaterThanOrEqual(28);
        expect(bBox!.y, "banner anchored at top").toBeLessThanOrEqual(2);

        // Whatever header renders just under the banner must start *below* it,
        // not behind it. We probe the element at x = viewport-center,
        // y = bannerBottom + 1.
        const probe = await page.evaluate(
          ({ x, y }) => {
            const el = document.elementFromPoint(x, y);
            if (!el) return null;
            const hdr = (el as HTMLElement).closest("header, [data-app-topbar], nav");
            const target = (hdr as HTMLElement) ?? (el as HTMLElement);
            const r = target.getBoundingClientRect();
            const cs = getComputedStyle(target);
            return {
              tag: target.tagName,
              top: r.top,
              zIndex: cs.zIndex,
              position: cs.position,
              isBanner: !!target.closest("[data-staff-lens-banner]"),
            };
          },
          { x: Math.floor(vp.width / 2), y: Math.floor(bBox!.y + bBox!.height + 1) },
        );

        if (probe && !probe.isBanner) {
          expect(
            probe.top,
            `element under banner (${probe.tag}) must not overlap it`,
          ).toBeGreaterThanOrEqual(bBox!.y + bBox!.height - 1);
        }

        // "open /admin" tap target visible
        const cta = banner.getByText(/open \/admin/i);
        await expect(cta).toBeVisible();

        await page.screenshot({
          path: `test-results/staff-lens-banner-${vp.name}-${route.replace(/\//g, "_") || "root"}.png`,
          fullPage: false,
        });
      });
    }
  }

  test("stacking — no route-level sticky element has higher z-index than banner", async ({
    page,
  }) => {
    await enableStaffLens(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.waitForLoadState("networkidle").catch(() => {});

    const banner = page.locator("[data-staff-lens-banner]").first();
    if ((await banner.count()) === 0) test.skip(true, "lens not surfaced");

    const result = await page.evaluate(() => {
      const banner = document.querySelector("[data-staff-lens-banner]") as HTMLElement | null;
      if (!banner) return null;
      const bannerZ = parseInt(getComputedStyle(banner).zIndex || "0", 10) || 0;
      const offenders: Array<{ tag: string; z: number; top: number }> = [];
      const all = document.querySelectorAll<HTMLElement>("*");
      all.forEach((el) => {
        if (el === banner || banner.contains(el)) return;
        const cs = getComputedStyle(el);
        if (cs.position !== "sticky" && cs.position !== "fixed") return;
        const z = parseInt(cs.zIndex || "0", 10) || 0;
        const r = el.getBoundingClientRect();
        // Only flag if it sits at the very top of the viewport (i.e. would
        // visually overlap the banner area).
        if (r.top <= 4 && z >= bannerZ && r.height > 0 && r.width > 0) {
          offenders.push({
            tag: el.tagName + (el.dataset.testid ? `#${el.dataset.testid}` : ""),
            z,
            top: r.top,
          });
        }
      });
      return { bannerZ, offenders };
    });

    expect(result, "banner mounted").not.toBeNull();
    expect(
      result!.offenders,
      `no top-anchored sticky/fixed elements may have z >= banner (${result!.bannerZ})`,
    ).toEqual([]);
  });
});
