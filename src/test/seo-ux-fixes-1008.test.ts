/**
 * Spec 018 lane S (T069): SEO / UX remediation guards for T030–T034 and
 * T060–T068. Behavioural where the unit is pure, source-pinned where the
 * behaviour lives inside a route/SSR handler.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({}) },
}));

import { buildHreflangAlternates, HREFLANG_LOCALES } from "@/lib/seo-i18n";
import { isSitemapEligible, renderUrlset } from "@/lib/sitemap-shared";
import { isUnackedDelivery } from "@/lib/push-delivery-stamp";
import { resolvePersistPlatform } from "@/lib/fcm";
import { buildLegalAcceptancePatch, signupAcceptance } from "@/lib/legal-acceptance";
import {
  CURRENT_GUIDELINES_VERSION,
  CURRENT_PRIVACY_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/legal-versions";

const src = (p: string) => readFileSync(p, "utf-8");

describe("T030 hreflang: reciprocal 7 + x-default, silent without a twin", () => {
  it("emits all seven locales plus one x-default for a twinned path", () => {
    const alts = buildHreflangAlternates("/club/abc");
    expect(HREFLANG_LOCALES).toHaveLength(7);
    expect(alts).toHaveLength(8);
    expect(alts.filter((a) => a.hrefLang === "x-default")).toHaveLength(1);
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/club/abc",
    );
  });
  it("is the same set from the locale twin (reciprocal)", () => {
    expect(buildHreflangAlternates("/ms-my/club/abc")).toEqual(buildHreflangAlternates("/club/abc"));
  });
  it("is empty for single-locale pages", () => {
    expect(buildHreflangAlternates("/store")).toEqual([]);
    expect(buildHreflangAlternates("/login")).toEqual([]);
  });
});

describe("T032 consent gate + bare callback", () => {
  it("exempts recovery routes from the consent modal", () => {
    const gate = src("src/components/legal/LegalConsentGate.tsx");
    for (const p of ["/reset-password", "/forgot-password", "/auth/callback", "/login"]) {
      expect(gate).toContain(`pathname === "${p}"`);
    }
  });
  it("a bare /auth/callback waits only 1.5s", () => {
    expect(src("src/routes/auth.callback.tsx")).toMatch(/hadCallbackPayload \? 8_000 : 1_500/);
  });
});

describe("T033a push: no false success", () => {
  it("getDeviceToken reports success only when the persist survived", () => {
    expect(src("src/lib/fcm.ts")).toContain("return cachedToken ?? null;");
  });
});

describe("T034a Playbook pill", () => {
  it("is hidden on checkout and cart", () => {
    expect(src("src/components/membership/PlaybookPill.tsx")).toMatch(
      /pathname\.startsWith\("\/checkout"\) \|\| pathname\.startsWith\("\/cart"\)\) return null/,
    );
  });
});

describe("T060 canonicals on league and session detail", () => {
  it.each([
    ["src/routes/leagues.$leagueId.tsx", "/leagues/"],
    ["src/routes/sessions.$sessionId.tsx", "/sessions/"],
  ])("%s emits an absolute self canonical", (file, seg) => {
    const s = src(file);
    expect(s).toContain(`const canonical = \`\${APP_ORIGIN}${seg}`);
    expect(s).toContain('links: [{ rel: "canonical", href: canonical }]');
  });
});

describe("T061 unknown ids are a real 404", () => {
  it("league: malformed id and missing row throw notFound()", () => {
    const s = src("src/routes/leagues.$leagueId.tsx");
    expect(s).toContain("if (!UUID_RE.test(params.leagueId)) throw notFound();");
    expect(s).toContain("if (!res.error && !res.data) throw notFound();");
  });
  it("session: malformed id and definitive miss throw notFound(); a failed probe does not", () => {
    const s = src("src/routes/sessions.$sessionId.tsx");
    expect(s).toContain("if (!UUID_RE.test(params.sessionId)) throw notFound();");
    expect(s).toContain("if (exists === false) throw notFound();");
    expect(s).not.toMatch(/throw redirect\(\{ to: "\/sessions" \}\)/);
    // The probe returns a boolean only — never row data.
    expect(s).toMatch(/\.from\("sessions"\)\s*\.select\("id"\)/);
    expect(s).toContain("notFoundComponent");
  });
});

describe("T062 PDP og:image:type matches the asset", () => {
  it("derives the type from the extension and omits it when unknown", () => {
    const s = src("src/routes/_tabs.product.$slug.tsx");
    expect(s).toContain('if (lower.endsWith(".webp")) return "image/webp";');
    expect(s).toContain('if (lower.endsWith(".png")) return "image/png";');
    expect(s).toMatch(/\.\.\.\(shareImageType \? \[\{ property: "og:image:type"/);
  });
});

describe("T063 sitemaps", () => {
  it("the index never advertises the empty UK stub", () => {
    expect(src("src/routes/sitemap[.]xml.ts")).not.toContain("sitemap-uk.xml");
  });
  it("locale URLs are listed only where a locale twin resolves", () => {
    expect(isSitemapEligible("/about")).toBe(true);
    expect(isSitemapEligible("/en-my/club/abc")).toBe(true);
    expect(isSitemapEligible("/ms-my")).toBe(true);
    expect(isSitemapEligible("/en-my/store")).toBe(false);
    expect(isSitemapEligible("/ms-my/login")).toBe(false);
  });
  it("renderUrlset drops twin-less locale URLs", async () => {
    const xml = await renderUrlset([
      { path: "/about" },
      { path: "/en-my/store" },
      { path: "/en-my/club/abc" },
    ]).text();
    expect(xml).toContain("<loc>https://ilwirsports.app/about</loc>");
    expect(xml).toContain("<loc>https://ilwirsports.app/en-my/club/abc</loc>");
    expect(xml).not.toContain("/en-my/store");
  });
});

describe("T064 signup records agreement versions", () => {
  const meta = {
    terms_version_accepted: CURRENT_TERMS_VERSION,
    privacy_version_accepted: CURRENT_PRIVACY_VERSION,
    guidelines_version_accepted: CURRENT_GUIDELINES_VERSION,
    terms_accepted_at: "2026-10-09T00:00:00.000Z",
    legal_accepted_region: "Asia/Kuala_Lumpur",
  };
  it("reads current-version acceptance from signup metadata", () => {
    const a = signupAcceptance(meta);
    expect(a?.docs).toEqual({ terms: true, privacy: true, guidelines: true });
    expect(a?.acceptedAt).toBe("2026-10-09T00:00:00.000Z");
  });
  it("an outdated or absent version does not count", () => {
    expect(signupAcceptance({ ...meta, terms_version_accepted: "2020.01.01" })?.docs.terms).toBe(
      false,
    );
    expect(signupAcceptance({})).toBeNull();
    expect(signupAcceptance(null)).toBeNull();
  });
  it("the patch is the same idempotent write for gate and signup", () => {
    const ctx = { ip: null, region: null, language: "en", device: null };
    const a = buildLegalAcceptancePatch({ terms: true, privacy: true, guidelines: false }, ctx, "T");
    expect(a).toEqual(
      buildLegalAcceptancePatch({ terms: true, privacy: true, guidelines: false }, ctx, "T"),
    );
    expect(a.terms_version_accepted).toBe(CURRENT_TERMS_VERSION);
    expect(a.privacy_version_accepted).toBe(CURRENT_PRIVACY_VERSION);
    expect(a).not.toHaveProperty("guidelines_version_accepted");
  });
  it("signup with a session and the gate both call recordLegalAcceptance", () => {
    expect(src("src/routes/login.tsx")).toMatch(/if \(data\.session\) \{\s*void recordLegalAcceptance\(/);
    const gate = src("src/components/legal/LegalConsentGate.tsx");
    expect(gate).toContain("signupAcceptance(userMeta)");
    expect(gate.match(/recordLegalAcceptance\(/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("T065 delivered_at stamp is reachable", () => {
  it("treats NULL and the DEFAULT now() value as un-acked", () => {
    const t = "2026-10-09T01:02:03.456789+00:00";
    expect(isUnackedDelivery({ delivered_at: null, created_at: t })).toBe(true);
    expect(isUnackedDelivery({ delivered_at: t, created_at: t })).toBe(true);
    expect(
      isUnackedDelivery({ delivered_at: "2026-10-09T01:02:09.000Z", created_at: t }),
    ).toBe(false);
  });
  it("the endpoint no longer guards delivered_at with IS NULL only", () => {
    const s = src("src/routes/api.public.push-track.ts");
    expect(s).toContain("isUnackedDelivery(row)");
    expect(s).toContain('q.eq("delivered_at", row.delivered_at)');
  });
});

describe("T066 fcm platform never downgrades to web", () => {
  it.each(["android-pwa", "ios-pwa", "android", "ios", "android-apk", "ios-app"])(
    "keeps %s when the same token detects as web",
    (p) => expect(resolvePersistPlatform(p, "web")).toBe(p),
  );
  it("upgrades and first writes use the detected platform", () => {
    expect(resolvePersistPlatform("web", "android-pwa")).toBe("android-pwa");
    expect(resolvePersistPlatform(null, "web")).toBe("web");
    expect(resolvePersistPlatform("desktop", "web")).toBe("web");
  });
});

describe("T067 hydration: no render-time environment reads", () => {
  it("session detail starts online and reads navigator.onLine after mount", () => {
    const s = src("src/routes/sessions.$sessionId.tsx");
    expect(s).toContain("useState<boolean>(true)");
    expect(s).not.toMatch(/useState<boolean>\(\(\) =>\s*typeof navigator/);
  });
  it("onboarding reads prefers-reduced-motion in an effect", () => {
    const s = src("src/routes/onboarding.tsx");
    expect(s).toContain("const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);");
  });
});

describe("T068 simulator cannot offer paid", () => {
  it("the UI has no paid option", () => {
    const s = src("src/routes/_authenticated/admin.notifications.hitpay-simulator.tsx");
    expect(s).not.toContain('<option value="paid">');
    expect(s).not.toContain('useState<"paid"');
  });
});
