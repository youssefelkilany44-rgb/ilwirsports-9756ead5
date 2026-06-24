/**
 * Social rails mobile smoke — visits the rail-hosting routes at the two
 * mobile breakpoints we care about (iPhone-like 375px and small-tablet
 * 768px) and asserts:
 *
 *   1. No console errors originate from the rails themselves
 *   2. No React render warnings ("Warning:" / "key prop" / hydration) fire
 *   3. The page mounts without an uncaught error
 *
 * This complements `e2e/social-rails-smoke.spec.ts` (which runs at the
 * default desktop viewport) so a layout regression that only manifests on
 * mobile — wrong stacking, overflow, hidden elements — fails in CI.
 */
import { test, expect, type ConsoleMessage } from "@playwright/test";

const RAIL_NAMES = [
  "FriendActivityRail",
  "FriendRequestsCard",
  "PeopleYouMightKnowRail",
];

const REACT_WARNING_PATTERNS = [
  /^Warning:/i,
  /Each child in a list should have a unique "key"/i,
  /Hydration failed/i,
  /Text content did not match/i,
];

const BREAKPOINTS = [
  { name: "mobile-375", width: 375, height: 812 },
  { name: "tablet-768", width: 768, height: 1024 },
];

const ROUTES = [
  { path: "/", rail: "FriendActivityRail" },
  { path: "/notifications", rail: "FriendRequestsCard" },
  { path: "/chats", rail: "PeopleYouMightKnowRail" },
];

for (const bp of BREAKPOINTS) {
  test.describe(`social rails — ${bp.name}`, () => {
    test.use({ viewport: { width: bp.width, height: bp.height } });

    for (const route of ROUTES) {
      test(`${route.path} mounts without rail errors or react warnings`, async ({
        page,
      }) => {
        const railErrors: string[] = [];
        const reactWarnings: string[] = [];
        const pageErrors: Error[] = [];

        page.on("console", (msg: ConsoleMessage) => {
          if (msg.type() !== "error" && msg.type() !== "warning") return;
          const text = msg.text();
          if (RAIL_NAMES.some((n) => text.includes(n))) {
            railErrors.push(text);
          }
          if (REACT_WARNING_PATTERNS.some((p) => p.test(text))) {
            reactWarnings.push(text);
          }
        });
        page.on("pageerror", (e) => pageErrors.push(e));

        await page.goto(route.path, { waitUntil: "domcontentloaded" });
        await page.waitForLoadState("networkidle").catch(() => {});

        expect(railErrors, `${route.rail} logged a console error`).toEqual([]);
        expect(reactWarnings, `React warning at ${route.path}`).toEqual([]);
        expect(
          pageErrors.map((e) => e.message),
          `uncaught error at ${route.path}`,
        ).toEqual([]);
      });
    }
  });
}
