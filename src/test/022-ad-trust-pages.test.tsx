/**
 * T101 — the trust pages: `/cookies`, `/disclaimer`, `/editorial-policy`.
 *
 * The task's own warning is the thing worth testing: **"Wrong: invented legal
 * claims. Restate what `privacy.tsx` and `terms.tsx` already say, and mark
 * anything new `[OWNER REVIEW]`."** So this test asserts two different classes
 * of property:
 *
 * 1. **Structural** — each page exists, is indexable (title, description,
 *    canonical, and *no* `noindex`), is linked from the footer, and is in the
 *    sitemap. An unindexable legal page is indistinguishable from a missing one.
 * 2. **Honesty** — `/cookies` and `/disclaimer` defer to the Privacy Policy and
 *    Terms respectively, and every page that makes a claim those documents do
 *    not make marks it `[OWNER REVIEW]`. A page with zero `[OWNER REVIEW]`
 *    markers while also introducing new language would be the failure this
 *    guards against.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderInProbe } from "./support/route-scan";
import { Route as CookiesRoute } from "@/routes/cookies";
import { Route as DisclaimerRoute } from "@/routes/disclaimer";
import { Route as EditorialRoute } from "@/routes/editorial-policy";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useServerFn: () => vi.fn(),
}));

function readCode(rel: string): string {
  const src = readFileSync(path.resolve(process.cwd(), rel), "utf8");
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** The `head()` result is a plain object, so it can be read without a render. */
function headOf(route: { options: { head?: () => any } }) {
  return route.options.head ? route.options.head() : {};
}

const PAGES = [
  { name: "cookies", route: CookiesRoute, path: "/cookies" },
  { name: "disclaimer", route: DisclaimerRoute, path: "/disclaimer" },
  { name: "editorial-policy", route: EditorialRoute, path: "/editorial-policy" },
] as const;

describe("T101 — the three trust pages exist and are indexable", () => {
  for (const page of PAGES) {
    it(`${page.path} declares a title, description and canonical, and no noindex`, () => {
      const head = headOf(page.route as any);
      const meta: any[] = head.meta ?? [];
      const links: any[] = head.links ?? [];

      expect(meta.some((m) => typeof m.title === "string" && m.title.length > 10)).toBe(true);
      expect(
        meta.some((m) => m.name === "description" && String(m.content).length > 40),
      ).toBe(true);
      // The failure this guards: a trust page that search engines may not index.
      expect(
        meta.some((m) => m.name === "robots" && /noindex/i.test(String(m.content))),
      ).toBe(false);
      expect(links.some((l) => l.rel === "canonical" && l.href === `https://ilwirsports.app${page.path}`)).toBe(
        true,
      );
    });
  }

  it("links all three from the footer", () => {
    const root = readCode("src/routes/__root.tsx");
    for (const p of ["/cookies", "/disclaimer", "/editorial-policy"]) {
      expect(root, `${p} must be reachable from the footer`).toContain(`href: "${p}"`);
    }
  });

  it("lists all three in the sitemap", () => {
    const sitemap = readCode("src/lib/sitemap-shared.ts");
    for (const p of ["/cookies", "/disclaimer", "/editorial-policy"]) {
      expect(sitemap, `${p} must be in STATIC_PAGE_ENTRIES`).toContain(`path: "${p}"`);
    }
  });

  it("/faq is a public, indexable page (not a redirect into signed-in settings)", () => {
    const faq = readCode("src/routes/faq.tsx");
    // Phase C merge (2026-10-24): two lanes built /faq differently; the public page wins
    // because a redirect into /settings (auth-gated) cannot be crawled for AdSense review.
    expect(faq).not.toMatch(/beforeLoad|redirect\(/);
    expect(faq).toContain("PublicFaqPage");
  });

  it("/faq is no longer noindex", () => {
    const faq = readCode("src/routes/faq.tsx");
    expect(faq).not.toMatch(/noindex/i);
    expect(faq).toContain("rel: \"canonical\"");
  });
});

describe("T101 — the pages restate rather than invent", () => {
  it("the cookies page defers to the Privacy Policy", () => {
    const code = readCode("src/routes/cookies.tsx");
    expect(code).toContain("/privacy#cookies");
    // The deferral is explicit, not implied.
    expect(code.toLowerCase()).toMatch(/governs|does not replace/);
  });

  it("the disclaimer defers to the Terms", () => {
    const code = readCode("src/routes/disclaimer.tsx");
    expect(code).toContain("/terms#liability");
    expect(code.toLowerCase()).toMatch(/governs|does not replace/);
  });

  it("marks new language [OWNER REVIEW] instead of asserting it", () => {
    for (const rel of [
      "src/routes/cookies.tsx",
      "src/routes/disclaimer.tsx",
      "src/routes/editorial-policy.tsx",
    ]) {
      const code = readCode(rel);
      expect(code, `${rel} introduces new claims and must flag them`).toContain("[OWNER REVIEW]");
    }
  });

  it("reproduces the Terms' own liability wording rather than paraphrasing it", () => {
    const terms = readCode("src/routes/terms.tsx");
    const disclaimer = readCode("src/routes/disclaimer.tsx");
    // Both must carry the same two load-bearing phrases.
    for (const phrase of ["as is", "indirect or consequential damages"]) {
      expect(terms).toContain(phrase);
      expect(disclaimer).toContain(phrase);
    }
  });
});

describe("T101 — the pages render", () => {
  for (const page of PAGES) {
    it(`${page.path} renders its sections`, async () => {
      const Page = (page.route as any).options.component as () => React.ReactElement;
      const { rendered } = await renderInProbe(<Page />);
      const text = rendered.container.textContent ?? "";
      expect(text.length).toBeGreaterThan(200);
      // The company name is the one fact every trust page must carry.
      expect(text).toContain("KILANY (M) SDN BHD");
    });
  }
});
