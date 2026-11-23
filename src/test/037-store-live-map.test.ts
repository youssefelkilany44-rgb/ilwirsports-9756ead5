import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolveDeclaredCountry, COUNTRY_AGGREGATE_PRIVACY_MIN } from "@/lib/admin-country-coordinates";
import { summarizeLiveTabs } from "@/lib/admin-store-live-view.functions";

const read = (path: string) => readFileSync(path, "utf8");
const source = read("src/lib/admin-store-live-view.functions.ts");
const atlasSource = read("src/lib/admin-users-geo.functions.ts");
const globe = read("src/components/admin/LiveViewGlobe.tsx");
const atlas = read("src/components/admin/GrowthAtlas.tsx");
const map = read("src/components/admin/StoreLiveView.tsx");
const storefront = read("src/components/store/Storefront.tsx");
const page = read("src/routes/admin.store.analytics.tsx");
const presence = read("src/components/store/useStorePresence.ts");
const NOW = Date.parse("2026-11-23T03:00:00.000Z");

const event = (name: string, session: string | null, secAgo: number, mode = "real") => ({
  name,
  session_id: session,
  user_id: null,
  props: { mode },
  created_at: new Date(NOW - secAgo * 1000).toISOString(),
});

describe("Spec 037 store five-minute live activity", () => {
  it("counts distinct tab sessions rather than every store-view event", () => {
    const result = summarizeLiveTabs([
      event("store_view", "tab-a", 10),
      event("store_presence", "tab-a", 20),
      event("product_view", "tab-b", 24),
      event("cart_add", "tab-b", 30),
    ], NOW);
    expect(result).toEqual({ activeTabSessions5m: 2, activeCarts10m: 1 });
  });

  it("excludes stale, sandbox, unknown-tab and future events", () => {
    const result = summarizeLiveTabs([
      event("store_presence", "stale", 360),
      event("store_presence", "preview", 2, "sandbox"),
      event("store_presence", null, 1),
      event("store_presence", "future", -100),
      event("store_presence", "good", 100),
      event("cart_add", "recent-cart", 570),
      event("cart_add", "old-cart", 680),
    ], NOW);
    expect(result).toEqual({ activeTabSessions5m: 1, activeCarts10m: 1 });
  });

  it("uses published privacy-safe country coordinates, never guessed cities", () => {
    const my = resolveDeclaredCountry("MY");
    expect(my).toMatchObject({ country: "Malaysia", code: "MY" });
    expect(my?.lat).toBeGreaterThan(0);
    expect(resolveDeclaredCountry("a place that is not a country")).toBeNull();
    expect(COUNTRY_AGGREGATE_PRIVACY_MIN).toBe(3);
  });
});

describe("Spec 037 live map authorization and UI integration", () => {
  it("gates the live feed behind admin auth and never returns visitor identities", () => {
    expect(source).toContain('requireSupabaseAuth');
    expect(source).toContain('_role: "admin"');
    expect(source).toContain('group.accounts.size >= COUNTRY_AGGREGATE_PRIVACY_MIN');
    expect(source).toContain('session_id');
    expect(source).toContain('knownAccounts30d');
    expect(source).toContain('entry.account_kind === "real"');
    expect(atlasSource).toContain('kindByUser.get(p.id) === "real"');
    expect(atlasSource).toContain('bucket.count >= minimumGroupCount');
    expect(atlasSource).toContain('if (kindByUser.get(p.id) !== "real" || orphanIds.has(p.id)) continue;');
    expect(atlasSource).toContain('city.count >= minimumGroupCount');
    expect(source).not.toContain("getUserById(");
    expect(map).not.toContain("navigator.geolocation");
    expect(map).toContain("const data = query.isError ? undefined : query.data");
    expect(map).toContain('{data && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">');
  });

  it("records only visible real-store tab heartbeats, never admin previews", () => {
    expect(storefront).toContain('useStorePresence(source === "live" && mode === "real")');
    expect(presence).toContain('document.visibilityState !== "visible"');
    expect(presence).toContain('60_000');
    expect(presence).toContain('track("store_presence"');
  });

  it("shows 2D and 3D store maps and unambiguous active-tab metrics", () => {
    expect(page).toContain('<StoreLiveView />');
    expect(map).toContain('data-testid="store-live-map-2d"');
    expect(map).toContain('data-testid="store-live-map-3d"');
    expect(map).toContain('Active tabs · 5m');
    expect(map).toContain('not unique people');
    expect(map).toContain('at least three known accounts');
  });

  it("retains Growth Atlas globe when no cities are mapped and enforces privacy", () => {
    expect(atlasSource).toContain('countryFallbacks: Array.from(countryFallbacks.values())');
    expect(globe).toContain('c.count >= minCount');
    expect(globe).toContain('precision: "country"');
    expect(globe).not.toContain('cities.length === 0 ? (');
    expect(atlas).toContain('minCount={SHOWCASE_MIN_CITY_COUNT}');
    expect(atlas).toContain("privacyLevel: showcase ? \"showcase\" : \"operations\"");
    expect(atlas).toContain('minCount={PRIVACY_MIN_CITY_COUNT}');
    expect(atlas).toContain("eligibleScope = showcase ? false : includeInternalTest");
    expect(globe).toContain('if (d.precision === "city") onOpenCity?.(d.city);');
    expect(globe).toContain("ref={wrapRef}");
    expect(globe).toContain('enabled: !showcase');
    expect(globe).toContain('{!showcase && (');
    const eventsHook = read("src/components/admin/useLiveGlobeEvents.ts");
    expect(eventsHook).toContain('useLiveGlobeEvents(cityByUser: Map<string, string>, enabled = true)');
    expect(eventsHook).toContain('if (!enabled || typeof window === "undefined")');
  });
});
