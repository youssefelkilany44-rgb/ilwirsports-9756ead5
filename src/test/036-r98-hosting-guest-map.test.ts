import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { deriveMapMarkers } from "@/lib/sessions-list-derive";
import { hostedMapLocations } from "@/lib/sessions/host-map-derive";
import { resolveHostingMapAccess } from "@/lib/sessions/hosting-map-access";

const route = readFileSync("src/routes/sessions.map.tsx", "utf8");
const server = readFileSync("src/lib/sessions/host-map.functions.ts", "utf8");
const newWizard = readFileSync("src/routes/sessions.new.tsx", "utf8");

describe("Spec036 R98 G1 — signed-out Hosting map must not show false host counts", () => {
  it("keeps Discover public and gates Hosting without relying on SSR beforeLoad", () => {
    expect(route).not.toContain("beforeLoad: async () => requireAuthClient()");
    expect(route).not.toContain("await requireAuthClient(");
    expect(route).toContain('resolveHostingMapAccess(mode, user?.id, authConfirmed)');
    expect(route).toContain('enabled: mode === "discover" && geoReady');
  });

  it("uses actual auth confirmation, not the 900ms fallback, to redirect a guest", () => {
    expect(route).toContain("const { user, authConfirmed } = useAuth()");
    expect(route).toContain('if (hostingAccess !== "sign-in") return');
    expect(route).toContain('to: "/login"');
    expect(newWizard).toContain("if (!state.authConfirmed) return;");
  });

  it("blocks the map editor, pins, and false zero while user resolution is pending", () => {
    const guard = route.indexOf('if (hostingAccess === "checking" || hostingAccess === "sign-in")');
    const mapSurface = route.indexOf("<DarkLeafletMap");
    expect(guard).toBeGreaterThan(0);
    expect(guard).toBeLessThan(mapSurface);
    expect(route).toContain('data-testid="map-hosting-auth-gate"');
    expect(route).toContain("Checking your account before opening your hosted sessions");
    expect(route).toContain("Sign in to view hosting");
    expect(route).toContain("Explore public sessions");
  });

  it("does not fetch private hosted records in guest context", () => {
    expect(route).toContain('enabled: mode === "hosting" && Boolean(user?.id)');
    expect(server).toContain("requireSupabaseAuth");
    expect(server).toContain('.eq("host_id", userId)');
    expect(route).toContain('queryKey: ["session-map-hosted", user?.id ?? null]');
  });

  it("preserves a valid focus id through login but not an arbitrary redirect URL", () => {
    expect(route).toContain("search.focus && isUUID(search.focus)");
    expect(route).toContain("encodeURIComponent(search.focus)");
    expect(route).toContain('redirect: hostingReturnPath');
    expect(route).not.toContain("redirect: window.location.href");
  });

  it("keeps route search mode synchronized and offers a working escape to public Discover", () => {
    expect(route).toContain('setMode(search.mode ?? "discover")');
    expect(route).toContain('onClick={() => setMode("discover")}');
    expect(route).toContain('search={{ mode: "discover" } as never}');
  });
});

describe("Spec036 R98 auth decisions — no flash or false empty state", () => {
  it("keeps Discover public whether signed in or not", () => {
    expect(resolveHostingMapAccess("discover", null, false)).toBe("public");
    expect(resolveHostingMapAccess("discover", null, true)).toBe("public");
    expect(resolveHostingMapAccess("discover", "user-a", true)).toBe("public");
  });
  it("does not turn timeout/unknown into an anonymous verdict", () => {
    expect(resolveHostingMapAccess("hosting", null, false)).toBe("checking");
  });
  it("redirects only after actual confirmation of anonymous auth", () => {
    expect(resolveHostingMapAccess("hosting", null, true)).toBe("sign-in");
  });
  it("lets confirmed or restoring users see their owned sessions", () => {
    expect(resolveHostingMapAccess("hosting", "host-a", true)).toBe("authorized");
    expect(resolveHostingMapAccess("hosting", "host-a", false)).toBe("authorized");
  });
});

describe("Spec036 R98 G5 — no invalid Leaflet coordinates", () => {
  const sample = (id: string, lat: unknown, lng: unknown) => ({
    id, lat, lng, title: id, visibility: "public",
  });

  it("keeps zero coordinates and valid negative coordinates", () => {
    const values = [sample("zero", 0, 0), sample("kl", 3.14, 101.69), sample("west", -5.5, -100.5)];
    expect(deriveMapMarkers(values).map((x) => x.id)).toEqual(["zero", "kl", "west"]);
  });

  it("rejects null, undefined, strings, NaN, Infinity and out-of-range coordinates", () => {
    const invalid = [
      sample("null", null, 2), sample("undef", undefined, 3),
      sample("string", "3.14", 100), sample("string-lng", 3.14, "100"),
      sample("nan", Number.NaN, 4), sample("infinity", 2, Infinity),
      sample("north-out", 90.1, 5), sample("south-out", -91, 2),
      sample("east-out", 3, 180.1), sample("west-out", 3, -181),
    ];
    expect(deriveMapMarkers(invalid)).toEqual([]);
  });

  it("is consistent with host map coordinate eligibility", () => {
    const rows = [sample("valid", 3.2, 101.1), sample("bad", 999, 101.1), sample("missing", null, null)];
    expect(deriveMapMarkers(rows).map((r) => r.id))
      .toEqual(hostedMapLocations(rows as any[]).map((r) => r.id));
  });

  it("still leaves invalid-location host sessions in the owner list, not on the map", () => {
    expect(server).toContain("hostedMapLocations(items).length");
    expect(route).toContain('data-testid="host-map-missing-venue"');
    expect(route).toContain('Location not mapped');
  });
});
