import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { eligibleHostedMapSessions, hostedMapLocations } from "@/lib/sessions/host-map-derive";
import { createSessionPinIcon } from "@/lib/map/pins";

const src = (path: string) => readFileSync(path, "utf8");
const server = src("src/lib/sessions/host-map.functions.ts");
const map = src("src/routes/sessions.map.tsx");
const home = src("src/components/LiveNearYou.tsx");
const css = src("src/styles.css");
const now = Date.parse("2026-11-15T06:00:00Z");
const upcoming = (fields: Record<string, unknown> = {}) => ({
  id: "session-1", host_id: "host-A", title: "Training", status: "open",
  start_at: "2026-12-25T10:00:00Z", end_at: "2026-12-25T12:00:00Z",
  lat: 40.7128, lng: -74.006, visibility: "private", ...fields,
});

describe("Spec036 R97 A157 — hosted sessions are not a nearby-discovery subset", () => {
  it("keeps the host's future private session even in another city/month", () => {
    expect(eligibleHostedMapSessions([upcoming()], "host-A", now)).toHaveLength(1);
    expect(hostedMapLocations([upcoming()])).toHaveLength(1);
  });

  it("keeps in-progress hosted sessions, including nullable end_at with 3h fallback", () => {
    const started = "2026-11-15T05:00:00Z";
    const rows = [upcoming({ id: "today", start_at: started, end_at: null }),
      upcoming({ id: "yesterday", start_at: "2026-11-14T02:00:00Z", end_at: null })];
    expect(eligibleHostedMapSessions(rows, "host-A", now).map((s) => s.id)).toEqual(["today"]);
  });

  it("excludes cancelled, completed, expired and other-host records", () => {
    const rows = [upcoming({ id: "cancel", status: "cancelled" }),
      upcoming({ id: "complete", status: "completed" }),
      upcoming({ id: "old", start_at: "2026-11-14T02:00:00Z", end_at: "2026-11-14T05:00:00Z" }),
      upcoming({ id: "other", host_id: "host-B" }), upcoming({ id: "mine" })];
    expect(eligibleHostedMapSessions(rows, "host-A", now).map((s) => s.id)).toEqual(["mine"]);
  });

  it("renders sessions lacking coordinates in list, never fake a pin", () => {
    const rows = [upcoming({ lat: null, lng: null }), upcoming({ id: "valid" }), upcoming({ id: "bad", lat: 999 })];
    expect(eligibleHostedMapSessions(rows, "host-A", now)).toHaveLength(3);
    expect(hostedMapLocations(rows).map((s) => s.id)).toEqual(["valid"]);
  });

  it("host server function is authenticated, user-scoped, independent of radius/time/visibility", () => {
    expect(server).toContain("requireSupabaseAuth");
    expect(server).toContain('.eq("host_id", userId)');
    expect(server).toContain('SESSION_LIST_WITH_SPORT');
    expect(server).toContain('end_at.gte.');
    expect(server).not.toContain('.in("visibility", ["public", "club"])');
    expect(server).not.toContain("radius_km");
    expect(server).toContain("eligibleHostedMapSessions");
  });

  it("map branches fetch before filtering and shows a true hosted map state", () => {
    expect(map).toContain("useServerFn(listMyHostedMapSessions)");
    expect(map).toContain('mode === "hosting" && Boolean(user?.id)');
    expect(map).toContain('enabled: mode === "discover" && geoReady');
    expect(map).toContain('queryKey: ["session-map-hosted", user?.id ?? null]');
    expect(map).toContain('data-testid="host-map-scope"');
    expect(map).toContain("My hosted sessions");
    expect(map).toContain('data-testid="host-map-empty"');
    expect(map).toContain('data-testid="host-map-missing-venue"');
    expect(map).not.toContain("list = list.filter((s: any) => s.host_id === user.id)");
  });

  it("viewport fits hosted pins and marks them as hosted without assuming GPS", () => {
    // R100: both modes fit valid session pins in visible map area; Hosting
    // still omits the viewer's GPS/region center even with one hosted marker.
    expect(map).toContain('fitScope={mode}');
    expect(map).toContain('buildMapFitCoordinates(fitScope, center, markers, selectedId)');
    expect(map).toContain('mapRef.current.fitBounds(L.latLngBounds(fitPoints)');
    expect(map).toContain('isHosted: mode === "hosting" && s?.host_id === user?.id');
    expect(map).toContain('if (mode === "hosting") return;');
    expect(map).toContain('marker.hostId === user?.id ||');
  });

  it("host pins use an accessible golden crown and a HOST badge", () => {
    const L = { divIcon: (options: Record<string, unknown>) => ({ options }) };
    const pin = createSessionPinIcon(L, { title: 'Hosted "Match" & Camp', isHosted: true, sportSlug: "football" });
    const html = String(pin.options.html);
    expect(html).toContain("ilwir-map-pin--hosted");
    expect(html).toContain("Hosted session: Hosted &quot;Match&quot; &amp; Camp");
    expect(html).toContain("HOST");
    expect(css).toContain(".ilwir-map-pin--hosted");
  });
});

describe("Spec036 R97 A158 — premium home radar sweep", () => {
  it("sweeps only when visible and motion is allowed, not the full card", () => {
    expect(home).toContain('data-testid="home-region-radar"');
    expect(home).toContain("useInView(radarRef, { amount: 0.25 })");
    expect(home).toContain("radarVisible && !reducedMotion");
    expect(home).toContain("ilwir-home-radar-sweep_4.8s_linear_infinite");
    expect(home).toContain('data-radar-motion={radarActive ? "running" : "paused"}');
    expect(home).toContain("const reduced = true;");
    expect(css).toContain("@keyframes ilwir-home-radar-sweep");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
