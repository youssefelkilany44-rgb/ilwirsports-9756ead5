/**
 * Spec 016 growth pins — FR-016-30..33 (SEO/AEO/GEO) and FR-016-40 (Settings).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("FR-016-32 sitemap lists the public hubs", () => {
  it("has /sessions, /clubs and /deen", async () => {
    const { STATIC_PAGE_ENTRIES } = await import("@/lib/sitemap-shared");
    const paths = STATIC_PAGE_ENTRIES.map((e) => e.path);
    for (const p of ["/sessions", "/clubs", "/deen"]) expect(paths).toContain(p);
  });
});

describe("hreflang only advertises locale twins that exist", () => {
  it("hasLocaleTwin", async () => {
    const { hasLocaleTwin } = await import("@/lib/seo-i18n");
    expect(hasLocaleTwin("/")).toBe(true);
    expect(hasLocaleTwin("/session/friday-futsal")).toBe(true);
    expect(hasLocaleTwin("/club/kl-lions")).toBe(true);
    // negative controls: these 404 under /en-my and /ms-my
    expect(hasLocaleTwin("/sessions")).toBe(false);
    expect(hasLocaleTwin("/clubs")).toBe(false);
    expect(hasLocaleTwin("/deen")).toBe(false);
    expect(hasLocaleTwin("/store")).toBe(false);
  });
});

describe("FR-016-33 Deen is public without exposing worship data", () => {
  const route = read("src/routes/_tabs.deen.tsx");
  const fns = read("src/lib/deen.functions.ts");
  const view = read("src/components/deen/PublicDeenView.tsx");

  it("is indexable with FAQPage + Breadcrumb", () => {
    expect(route).not.toContain("noindex");
    expect(route).toContain("buildFaqJsonLd(DEEN_FAQ_EN, DEEN_URL)");
    expect(route).toContain("buildBreadcrumbJsonLd(");
  });
  it("is a public tab path", async () => {
    const { isPublicTabPath } = await import("@/lib/tabs-auth-guard");
    expect(isPublicTabPath("/deen")).toBe(true);
  });
  it("guests get PublicDeenView, never the private feed", () => {
    expect(strip(route)).toMatch(/if \(!mounted \|\| loading \|\| !user\) return <PublicDeenView \/>;/);
    expect(view).not.toMatch(/getDeenFeed|prayer_logs|dua_bookmarks|user_deen_settings|togglePrayer/);
  });
  it("the public server fn reads only the shared library tables", () => {
    const start = fns.indexOf("export const getPublicDeenContent");
    const body = strip(fns.slice(start, fns.indexOf("export const togglePrayer", start)));
    expect(body).toContain('.from("duas")');
    expect(body).toContain('.from("quran_cards")');
    expect(body).not.toMatch(/prayer_logs|dua_bookmarks|user_deen_settings|auth\.uid|userId/);
    expect(body).not.toContain("requireSupabaseAuth");
  });
});

describe("FR-016-30/31 hub heads", () => {
  it("sessions and clubs use the shared hub head with FAQ", () => {
    const sessions = read("src/routes/_tabs.sessions.tsx");
    const clubs = read("src/routes/_tabs.clubs.tsx");
    expect(sessions).toContain("faq: SESSIONS_FAQ");
    expect(clubs).toContain("faq: CLUBS_FAQ");
    // The visible FAQ is localized through SessionsHubFaq; the head keeps
    // the English SESSIONS_FAQ for the JSON-LD.
    expect(sessions).toContain("<SessionsHubFaq />");
    expect(sessions).toContain('t("sessions.faq.q1")');
    expect(clubs).toContain("<HubFaq items={CLUBS_FAQ} />");
    expect(clubs).not.toMatch(/Join private ILWIR club/);
  });
  it("buildHubHead emits twitter, canonical, breadcrumb and FAQ", async () => {
    const { buildHubHead, SESSIONS_FAQ } = await import("@/lib/seo-hub-head");
    const h = buildHubHead({ path: "/sessions", name: "Sessions", title: "T", description: "D", faq: SESSIONS_FAQ });
    const names = h.meta.map((m: any) => m.name ?? m.property);
    for (const n of ["twitter:card", "twitter:title", "og:image", "og:locale"]) expect(names).toContain(n);
    expect(h.links[0].href).toBe("https://ilwirsports.app/sessions");
    const ld = h.scripts.map((s) => s.children).join("\n");
    expect(ld).toContain('"BreadcrumbList"');
    expect(ld).toContain('"FAQPage"');
  });
  it("home has its own twitter card", () => {
    expect(read("src/routes/_tabs.index.tsx")).toContain('name: "twitter:title"');
  });
  it("llms.txt matches the Organization areaServed truth", () => {
    const llms = read("src/lib/llms-static.ts");
    expect(llms).not.toContain("16+ countries");
    expect(llms).toContain("Malaysia, Indonesia, the United Kingdom and the UAE");
  });
});

describe("FR-016-40 Settings is easy to find", () => {
  const profile = read("src/routes/_tabs.profile.tsx");
  it("quick links start with Settings & privacy and include Help", () => {
    const first = profile.indexOf('label: t("profile.links.settings")');
    const orders = profile.indexOf('label: "My orders"');
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(orders);
    expect(profile).toContain('to: "/settings/support" as const');
  });
  it("the Membership row is no longer a dead tap", () => {
    expect(profile).toContain('to: "/membership" as const');
  });
  it("the gear has a one-time hint", () => {
    expect(profile).toContain("<SettingsHint />");
    expect(read("src/components/profile/SettingsHint.tsx")).toContain("ilwir:profile_settings_hint_v1");
  });
});

describe("new i18n keys ship in all 7 locales", () => {
  const i18n = read("src/lib/i18n.tsx").split("\n");
  const keys = [
    "deen.public.h1", "deen.public.intro", "deen.public.cta", "deen.public.privacy",
    "deen.public.faq.q1", "deen.public.faq.a1", "deen.public.faq.a4",
    "profile.links.settings", "profile.links.settingsValue", "profile.links.help",
    "profile.settingsHint", "profile.settingsHintDismiss",
  ];
  it.each(keys)("%s", (key) => {
    const line = i18n.find((l) => l.includes(`"${key}":`));
    expect(line, key).toBeTruthy();
    const arr = JSON.parse(line!.slice(line!.indexOf("[")).replace(/,\s*$/, ""));
    expect(arr).toHaveLength(7);
    for (const s of arr) expect(String(s).trim().length).toBeGreaterThan(0);
  });
});
