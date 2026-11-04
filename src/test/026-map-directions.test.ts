/**
 * Spec 026 T025 — directions come from the Mapbox Directions API through the
 * Lovable connector gateway, never from a straight line drawn in the browser.
 *
 * The contract is a small union so the UI can be honest: a missing connection is
 * `not_configured`, a real "no road between these points" is `no_route`, and any
 * other failure is `upstream`. A fabricated route would be worse than no route.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: (validator: (d: unknown) => unknown) => {
        chain.validator = validator;
        return chain;
      },
      handler:
        (handler: (args: { data: unknown }) => unknown) =>
        async (options: { data?: unknown } = {}) =>
          handler({ data: chain.validator ? chain.validator(options.data ?? {}) : options.data }),
    };
    return chain;
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const fetchMock = vi.fn();

const FROM = { lat: 3.1, lng: 101.6 };
const TO = { lat: 3.2, lng: 101.7 };

async function directions(data: unknown) {
  const { getMapDirections } = await import("@/lib/map-directions.functions");
  return (getMapDirections as unknown as (o: unknown) => Promise<any>)({ data });
}

function routeOk(body: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce({ ok: status >= 200 && status < 300, status, json: async () => body });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  process.env.LOVABLE_API_KEY = "lovable-test-key";
  process.env.MAPBOX_API_KEY = "mapbox-connection-key";
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.LOVABLE_API_KEY;
  delete process.env.MAPBOX_API_KEY;
});

describe("026 T025 getMapDirections", () => {
  it("returns the real route geometry, duration and distance", async () => {
    routeOk({
      routes: [
        {
          geometry: { coordinates: [[101.6, 3.1], [101.65, 3.15], [101.7, 3.2]] },
          duration: 640.5,
          distance: 5200.2,
        },
      ],
    });

    const out = await directions({ from: FROM, to: TO, profile: "driving" });
    expect(out).toEqual({
      ok: true,
      // [lat, lng] pairs, ready for a Leaflet polyline.
      coords: [[3.1, 101.6], [3.15, 101.65], [3.2, 101.7]],
      durationS: 641,
      distanceM: 5200,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("calls the connector gateway with the connector headers and the requested profile", async () => {
    routeOk({ routes: [{ geometry: { coordinates: [[101.6, 3.1], [101.7, 3.2]] }, duration: 60, distance: 100 }] });
    await directions({ from: FROM, to: TO, profile: "walking" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://connector-gateway.lovable.dev/mapbox/directions/v5/mapbox/walking/101.6,3.1;101.7,3.2?geometries=geojson&overview=full",
    );
    expect(init.headers).toEqual({
      Authorization: "Bearer lovable-test-key",
      "X-Connection-Api-Key": "mapbox-connection-key",
    });
    // The secret never appears in the URL.
    expect(String(url)).not.toContain("mapbox-connection-key");
  });

  it("defaults to driving when no profile is given", async () => {
    routeOk({ routes: [{ geometry: { coordinates: [[101.6, 3.1], [101.7, 3.2]] }, duration: 60, distance: 100 }] });
    await directions({ from: FROM, to: TO });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/directions/v5/mapbox/driving/");
  });

  it("reports not_configured without calling the gateway when the connection is missing", async () => {
    delete process.env.MAPBOX_API_KEY;
    const out = await directions({ from: FROM, to: TO });
    expect(out).toEqual({ ok: false, code: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports no_route for a real 422 and upstream for any other failure", async () => {
    routeOk({ message: "No route found" }, 422);
    expect(await directions({ from: FROM, to: TO })).toEqual({ ok: false, code: "no_route" });

    routeOk({ message: "boom" }, 500);
    expect(await directions({ from: FROM, to: TO })).toEqual({ ok: false, code: "upstream" });
  });

  it("reports no_route when the payload carries no usable line", async () => {
    routeOk({ routes: [] });
    expect(await directions({ from: FROM, to: TO })).toEqual({ ok: false, code: "no_route" });

    routeOk({ routes: [{ geometry: { coordinates: [[101.6, 3.1]] }, duration: 1, distance: 1 }] });
    expect(await directions({ from: FROM, to: TO })).toEqual({ ok: false, code: "no_route" });
  });

  it("reports upstream when the request throws or is aborted", async () => {
    fetchMock.mockRejectedValueOnce(new Error("The operation was aborted"));
    expect(await directions({ from: FROM, to: TO })).toEqual({ ok: false, code: "upstream" });
  });

  it("rejects out-of-range coordinates and unknown keys before any network call", async () => {
    await expect(directions({ from: { lat: 91, lng: 101.6 }, to: TO })).rejects.toThrow();
    await expect(directions({ from: FROM, to: { lat: 3.2, lng: 181 } })).rejects.toThrow();
    await expect(directions({ from: FROM, to: TO, profile: "cycling" })).rejects.toThrow();
    await expect(directions({ from: FROM, to: TO, mode: "driving" })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
