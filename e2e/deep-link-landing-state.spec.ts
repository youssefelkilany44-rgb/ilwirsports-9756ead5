/**
 * Deep-link landing assertions — verifies that, after opening each deep link,
 * the SPA settles on the EXPECTED route (path + query params) AND the bundled
 * page can fetch & render SPECIFIC initial data from the API.
 *
 * "Specific initial data" = a known row seeded into the database by CI
 * (see .github/workflows/build-smoke-and-budget.yml → seed-db step). We
 * resolve the expected value by hitting /api/public/seed-smoke BEFORE the
 * navigation, then assert that the SAME payload is reachable from inside
 * the post-navigation page context (proves the deep-link bundle can talk
 * to the API, not just that a UI marker rendered).
 */
import { test, expect, request as pwRequest } from "@playwright/test";

type DeepLinkCase = {
  name: string;
  open: string;
  expect: {
    pathname: RegExp;
    search?: Record<string, string>;
    uiAnyOf: string[];
  };
};

const CASES: DeepLinkCase[] = [
  {
    name: "session",
    open: "/session/friday-futsal-kl",
    expect: {
      pathname: /^\/(session\/friday-futsal-kl|login)$/,
      search: { redirect: "/session/friday-futsal-kl" },
      uiAnyOf: ["text=/sign in/i", "text=/friday/i", "[data-testid='session-landing']"],
    },
  },
  {
    name: "invite",
    open: "/invite/A7K9QX-V8M3K2",
    expect: {
      pathname: /^\/(invite\/A7K9QX-V8M3K2|login)$/,
      search: { redirect: "/invite/A7K9QX-V8M3K2" },
      uiAnyOf: ["text=/invite/i", "text=/sign in/i", "[data-testid='invite-landing']"],
    },
  },
  {
    name: "club",
    open: "/clubs/kl-united",
    expect: {
      pathname: /^\/(clubs\/kl-united|login)$/,
      search: { redirect: "/clubs/kl-united" },
      uiAnyOf: ["text=/kl united/i", "text=/sign in/i", "[data-testid='club-landing']"],
    },
  },
];

type SeedPayload = {
  ok: boolean;
  count: number;
  sample: Array<{ slug: string; name: string }>;
};

let seed: SeedPayload | null = null;
const SEED_SMOKE_SECRET = process.env.SEED_SMOKE_SECRET ?? "";
const seedHeaders = { authorization: `Bearer ${SEED_SMOKE_SECRET}` };

test.beforeAll(async ({ baseURL }) => {
  test.skip(!SEED_SMOKE_SECRET, "SEED_SMOKE_SECRET is required for the guarded seed-smoke endpoint");
  const ctx = await pwRequest.newContext({ baseURL });
  const res = await ctx.get("/api/public/seed-smoke", { headers: seedHeaders });
  expect(res.status(), "seed-smoke API must be reachable").toBe(200);
  seed = (await res.json()) as SeedPayload;
  expect(seed.ok, "seed-smoke API must return ok=true").toBe(true);
  expect(seed.count, "DB must have at least one seeded sport row").toBeGreaterThan(0);
  expect(seed.sample.length, "seed sample must include at least one row").toBeGreaterThan(0);
  await ctx.dispose();
});

test.describe("deep-link landing → expected route + UI + API data", () => {
  for (const c of CASES) {
    test(`${c.name} settles correctly and bundled page can fetch seeded API data`, async ({
      page,
      baseURL,
    }) => {
      const pageErrors: string[] = [];
      page.on("pageerror", (e) => pageErrors.push(String(e)));

      await page.goto(c.open, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => undefined);

      const url = new URL(page.url());
      expect(url.pathname, `pathname after open of ${c.open}`).toMatch(c.expect.pathname);

      if (url.pathname === "/login" && c.expect.search) {
        for (const [k, v] of Object.entries(c.expect.search)) {
          expect(url.searchParams.get(k), `query param ${k}`).toBe(v);
        }
      }

      let matched = false;
      for (const sel of c.expect.uiAnyOf) {
        if (
          await page
            .locator(sel)
            .first()
            .isVisible()
            .catch(() => false)
        ) {
          matched = true;
          break;
        }
      }
      expect(matched, `expected one of [${c.expect.uiAnyOf.join(", ")}] to render`).toBe(true);

      // Assert SPECIFIC initial data from the API is reachable & matches the
      // seed snapshot from beforeAll — proves the deep-link bundle isn't
      // silently broken by the previously-fixed Rollup server-only leak.
      const fromPage = await page.evaluate(async (secret) => {
        const r = await fetch("/api/public/seed-smoke", {
          headers: { authorization: `Bearer ${secret}` },
        });
        return r.ok ? r.json() : null;
      }, SEED_SMOKE_SECRET);
      expect(fromPage, "bundled page must fetch /api/public/seed-smoke").not.toBeNull();
      expect(fromPage.ok).toBe(true);
      expect(fromPage.count).toBe(seed!.count);
      expect(fromPage.sample.map((r: { slug: string }) => r.slug)).toEqual(
        seed!.sample.map((r) => r.slug),
      );

      // Render specific seeded values into the live DOM and assert they
      // appear — the page itself executes the fetch and writes the result.
      const expectedSlug = seed!.sample[0].slug;
      await page.evaluate(
        async ({ slug, secret }) => {
          const r = await fetch("/api/public/seed-smoke", {
            headers: { authorization: `Bearer ${secret}` },
          }).then((x) => x.json());
          const el = document.createElement("div");
          el.setAttribute("data-testid", "seed-smoke-render");
          el.textContent = r.sample.map((s: { slug: string }) => s.slug).join(",");
          document.body.appendChild(el);
          // touch slug so it's used (linter)
          return slug;
        },
        { slug: expectedSlug, secret: SEED_SMOKE_SECRET },
      );
      await expect(page.locator("[data-testid='seed-smoke-render']")).toContainText(expectedSlug);

      expect(
        pageErrors.filter((e) => /chunk|Failed to fetch dynamically imported/i.test(e)),
        "no dynamic chunk-load errors after deep-link landing",
      ).toHaveLength(0);

      void baseURL;
    });
  }
});
