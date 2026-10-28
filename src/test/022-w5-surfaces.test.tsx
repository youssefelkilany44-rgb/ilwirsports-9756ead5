/**
 * 022 / Phase C W5 — the remaining surfaces: city/sport session summary (zero fee,
 * Link), the sessions list reading one deferred tab, the home hero wiring, the
 * orphaned home.proof keys, and locale coverage for every key this lane adds.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LOCALES, LocaleStoreProvider, translate } from "@/lib/i18n";
import { SportSessionSummary } from "@/components/seo/SportSessionSummary";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, ...rest }: any) =>
    createElement("a", { href: String(to), "data-params": JSON.stringify(params ?? {}), ...rest }, children),
}));

function render(props: Record<string, unknown>) {
  return renderToStaticMarkup(
    createElement(LocaleStoreProvider as any, { initial: "en" as const }, createElement(SportSessionSummary as any, props)),
  );
}

const summaryWithFreeSession = {
  city: "Kuala Lumpur",
  sport: "Futsal",
  summary: { count: 2, priceRanges: [{ currency: "MYR", count: 2, minFeeCents: 0, maxFeeCents: 0 }] },
  sessions: [
    { id: "free-1", title: "Free game", slug: "free-game", start_at: "2026-11-01T10:00:00Z", fee_cents: 0, currency: "MYR", venue_name: "Court A", city: "Kuala Lumpur", capacity: 10, sport: "Futsal", lat: null, lng: null },
    { id: "paid-2", title: "Paid game", slug: null, start_at: "2026-11-02T10:00:00Z", fee_cents: 1000, currency: "MYR", venue_name: null, city: "Kuala Lumpur", capacity: 10, sport: "Futsal", lat: null, lng: null },
  ],
};

describe("SportSessionSummary (022 W5)", () => {
  it("shows Free for a zero fee instead of a 0.00 price", () => {
    const markup = render(summaryWithFreeSession);
    expect(markup).toContain("Free");
    expect(markup).not.toContain("MYR 0.00");
    expect(markup).not.toMatch(/MYR\s*0\.00/);
    // The paid session still shows its real fee.
    expect(markup).toMatch(/MYR\s10\.00/);
  });

  it("negative control: a non-zero fee is never labelled Free", () => {
    const markup = render({
      ...summaryWithFreeSession,
      summary: { count: 1, priceRanges: [{ currency: "MYR", count: 1, minFeeCents: 500, maxFeeCents: 500 }] },
      sessions: [summaryWithFreeSession.sessions[1]],
    });
    expect(markup).not.toContain("Free");
    expect(markup).toMatch(/MYR\s5\.00/);
  });

  it("links each session through the router, using the real route params", () => {
    const markup = render(summaryWithFreeSession);
    expect(markup).toContain('href="/session/$slug"');
    expect(markup).toContain('data-params="{&quot;slug&quot;:&quot;free-game&quot;}"');
    expect(markup).toContain('href="/sessions/$sessionId"');
    expect(markup).toContain('data-params="{&quot;sessionId&quot;:&quot;paid-2&quot;}"');
    expect(markup).not.toMatch(/href="\/sessions\/paid-2"/);
  });

  it("source pin: no raw anchors remain for session links", () => {
    const src = read("src/components/seo/SportSessionSummary.tsx");
    expect(src).not.toMatch(/<a\s/);
    expect(src).toContain("<Link");
  });
});

describe("sessions list reads one deferred tab (022 W5)", () => {
  const src = read("src/routes/_tabs.sessions.tsx");
  const start = src.indexOf("<SessionsList");
  const end = src.indexOf("emptyTab={deferredIsMineTab", start);
  const listProps = src.slice(start, src.indexOf("/>", end));

  it("the SessionsList props never read the visible isMineTab", () => {
    expect(start).toBeGreaterThan(-1);
    expect(listProps).not.toMatch(/\bisMineTab\b/);
  });

  it("emptyTab, isLoading and hasNextPage come from the deferred tab", () => {
    expect(listProps).toMatch(/emptyTab=\{deferredIsMineTab \? deferredSubTab : undefined\}/);
    expect(listProps).toMatch(/isLoading=\{isDiscoveryLoading\(deferredIsMineTab \?/);
    expect(listProps).toMatch(/hasNextPage=\{deferredIsMineTab \? false/);
  });

  it("keeps the T020 INP fix: the list key and the visible pill stay as they were", () => {
    expect(src).toMatch(/key=\{deferredListMode\}/);
    expect(src).toMatch(/const displayList = deferredIsMineTab \? mineList : list;/);
  });
});

describe("home hero and orphaned keys (022 W5)", () => {
  it("the home route uses one implementation of the hero links, both 44px", () => {
    const home = read("src/routes/_tabs.index.tsx");
    expect(home).toMatch(/<Link\s+to="\/sessions\/map"[\s\S]*?min-h-\[44px\]/);
    expect(home).toMatch(/<Link\s+to="\/discover"[\s\S]*?min-h-\[44px\]/);
    expect(existsSync(join(ROOT, "src/components/root/HomeDiscoveryActions.tsx"))).toBe(false);
  });

  it("the home diagnostics panel is always mounted and gates itself on the lens", () => {
    const home = read("src/routes/_tabs.index.tsx");
    expect(home).toContain("<HomeFeedDiagnosticsPanel />");
    // The panel is no longer behind the debug gate (the DevGpsSimulator gate further down is unrelated).
    expect(home).not.toMatch(/isDebugSurfaceVisible\(\)\s*\?\s*<HomeFeedDiagnosticsPanel/);
    const panel = read("src/components/home/HomeFeedDiagnosticsPanel.tsx");
    // 026 T041: the lens gate still decides whether anything renders; the
    // carousel probes stay behind the admin check inside that gate.
    expect(panel).toMatch(/if \(!enabled\) return null;/);
    expect(panel).toMatch(/\{isAdmin \? <HomeFeedCarouselDiagnostics \/> : null\}/);
  });

  it("home.proof.aria and home.proof.loading are gone from every locale and the code", () => {
    const i18n = read("src/lib/i18n.tsx");
    expect(i18n).not.toMatch(/"home\.proof\.(aria|loading)"/);
    const sources = ["src/components/home/GlobalProofTiles.tsx", "src/routes/_tabs.index.tsx"].map(read).join("\n");
    expect(sources).not.toMatch(/home\.proof\.(aria|loading)/);
  });
});

describe("locale coverage for every key this lane adds (022 W5)", () => {
  const KEYS = [
    "staff.lens.label",
    "staff.lens.actions",
    "staff.lens.openAdmin",
    "staff.lens.explainer",
    "staff.lens.gotIt",
    "staff.lens.backToMember",
    "staff.diag.status.ok",
    "staff.diag.status.warn",
    "staff.diag.status.fail",
    "staff.diag.status.unknown",
    "staff.diag.whatItMeans",
    "staff.diag.whatToDo",
    "staff.diag.copyError",
    "staff.diag.copied",
    "staff.diag.copyFailed",
    "staff.diag.goodIs",
    "staff.diag.checked",
    "staff.homeFeed.summary",
    "staff.homeFeed.clubs",
    "staff.homeFeed.sessions",
    "staff.homeFeed.tournaments",
    "staff.homeFeed.sponsors",
    "staff.homeFeed.whatsapp_groups",
    "staff.homeFeed.rows",
    "staff.homeFeed.latency",
    "staff.homeFeed.under",
    "staff.homeFeed.failMeans",
    "staff.homeFeed.failTodo",
    "staff.homeFeed.slowMeans",
    "staff.homeFeed.slowTodo",
    "sessions.fee.free",
  ];

  it("every key resolves in all seven locales with no missing-key marker", () => {
    expect(LOCALES).toHaveLength(7);
    for (const locale of LOCALES) {
      for (const key of KEYS) {
        const probe = key === "staff.lens.actions" ? translate(locale, key, { count: 2 }) : translate(locale, key, { count: 2, threshold: "x", time: "x", ms: 1, seconds: "1" });
        expect(probe, `${locale} ${key}`).not.toContain("⟦");
        expect(probe.trim(), `${locale} ${key}`).not.toBe("");
      }
    }
  });

  it("English plural forms select the one or other key", () => {
    expect(translate("en", "staff.lens.actions", { count: 1 })).toBe("1 action today");
    expect(translate("en", "staff.lens.actions", { count: 3 })).toBe("3 actions today");
  });
});
