// @vitest-environment node
/**
 * 030 T050 — session pages must feel instant.
 *
 * Source-contract test: the route is 2 400 lines and mounting it would test the
 * harness, not the caching policy. Every assertion below names a real user
 * symptom (full-screen spinner on back navigation, map mount during first
 * paint, re-derivation on every render).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DETAIL = "src/routes/sessions.$sessionId.tsx";
const MAP = "src/routes/sessions.map.tsx";

describe("030 T050 — session performance contract", () => {
  it("gives every detail query a staleTime and gcTime, and keeps previous data", () => {
    const src = readFileSync(DETAIL, "utf8");
    const stale = (src.match(/staleTime:/g) ?? []).length;
    const gc = (src.match(/gcTime:/g) ?? []).length;
    // Eight useQuery definitions; a missing option is a spinner on back nav.
    expect(stale).toBeGreaterThanOrEqual(8);
    expect(gc).toBeGreaterThanOrEqual(8);
    expect(src).toContain("placeholderData: (prev: any) => prev");
  });

  it("does not eagerly mount the Leaflet map during first paint", () => {
    const src = readFileSync(DETAIL, "utf8");
    // T020 moved the map into VenuePrayerSurface; the route must mount that once.
    expect(src.match(/<VenuePrayerSurface/g) ?? []).toHaveLength(1);
    const surface = readFileSync("src/components/sessions/VenuePrayerSurface.tsx", "utf8");
    expect(surface).toContain("DeferredMapMount");
    // The map must be a child of the deferred wrapper, not a bare sibling.
    const start = surface.indexOf("<DeferredMapMount");
    const map = surface.indexOf("<PremiumSessionMap", start);
    const close = surface.indexOf("</DeferredMapMount>", start);
    expect(start).toBeGreaterThan(-1);
    expect(map).toBeGreaterThan(start);
    expect(close).toBeGreaterThan(map);
    const mount = readFileSync("src/components/sessions/DeferredMapMount.tsx", "utf8");
    expect(mount).toContain("data-deferred-map");
    expect(mount).toContain("IntersectionObserver");
  });

  it("uses the pure marker derivation in the map route instead of inline mapping", () => {
    const src = readFileSync(MAP, "utf8");
    expect(src).toContain('import { deriveMapMarkers } from "@/lib/sessions-list-derive"');
    expect(src).toContain("deriveMapMarkers(sessions)");
    expect(src).not.toContain(".filter((s: any) => s.lat != null && s.lng != null)\n        .map((s: any) => ({\n          id: s.id");
  });

  it("keeps the session-detail classifier and realtime hook intact", () => {
    const src = readFileSync(DETAIL, "utf8");
    expect(src).toContain("classifySessionDetail");
    expect(src).toContain("useSessionDetailRealtime");
    expect(src).toContain("refetchOnWindowFocus: false");
  });

  it("does not disable realtime refresh to fake speed", () => {
    const src = readFileSync(DETAIL, "utf8");
    expect(src).toContain('qc.invalidateQueries({ queryKey: ["session", sessionId] })');
    expect(src).not.toContain("staleTime: Infinity");
    expect(src).not.toContain("gcTime: Infinity");
  });
});
