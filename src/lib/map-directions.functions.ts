import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Spec 026 T025 — a real road route between two points, server-side.
 *
 * Mapbox Directions is called through the Lovable connector gateway with the
 * same headers as `geocode.server.ts`, so the Mapbox token stays on the server
 * and never reaches the browser. The result is a union, because the UI has to
 * be able to say "no route" instead of drawing a straight line and calling it a
 * route:
 *
 *   { ok: true,  coords: [lat, lng][], durationS, distanceM }
 *   { ok: false, code: "not_configured" | "no_route" | "upstream" }
 */

const MAPBOX_GATEWAY = "https://connector-gateway.lovable.dev/mapbox";
const TIMEOUT_MS = 6000;

const point = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })
  .strict();

const directionsInput = z
  .object({
    from: point,
    to: point,
    profile: z.enum(["driving", "walking"]).optional(),
  })
  .strict();

export type DirectionsResult =
  | {
      ok: true;
      /** Leaflet order: [lat, lng] pairs, ready for a polyline. */
      coords: Array<[number, number]>;
      durationS: number;
      distanceM: number;
    }
  | { ok: false; code: "not_configured" | "no_route" | "upstream" };

function mapboxConnectionKey(): string | null {
  return (
    process.env.MAPBOX_API_KEY ||
    process.env.MAPBOX_CONNECTION_API_KEY ||
    process.env.LOVABLE_CONNECTOR_MAPBOX_API_KEY ||
    null
  );
}

// Signed-in only: each call is a metered Mapbox request.
export const getMapDirections = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => directionsInput.parse(d))
  .handler(async ({ data }): Promise<DirectionsResult> => {
    const lovableKey = process.env.LOVABLE_API_KEY;
    const connectionKey = mapboxConnectionKey();
    if (!lovableKey || !connectionKey) return { ok: false, code: "not_configured" };

    const profile = data.profile ?? "driving";
    const path = `${data.from.lng},${data.from.lat};${data.to.lng},${data.to.lat}`;
    const url = `${MAPBOX_GATEWAY}/directions/v5/mapbox/${profile}/${path}?geometries=geojson&overview=full`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": connectionKey,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        // Mapbox answers 422 with code "NoRoute" when no road connects the points.
        return { ok: false, code: res.status === 422 ? "no_route" : "upstream" };
      }
      const body: any = await res.json();
      const route = Array.isArray(body?.routes) ? body.routes[0] : null;
      const line = route?.geometry?.coordinates;
      if (!route || !Array.isArray(line) || line.length < 2) {
        return { ok: false, code: "no_route" };
      }
      const coords: Array<[number, number]> = [];
      for (const pair of line) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const lng = Number(pair[0]);
        const lat = Number(pair[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        coords.push([lat, lng]);
      }
      const durationS = Number(route.duration);
      const distanceM = Number(route.distance);
      if (coords.length < 2) return { ok: false, code: "no_route" };
      if (!Number.isFinite(durationS) || !Number.isFinite(distanceM)) {
        return { ok: false, code: "upstream" };
      }
      return {
        ok: true,
        coords,
        durationS: Math.round(durationS),
        distanceM: Math.round(distanceM),
      };
    } catch {
      // Abort and network failures are the same thing to the caller: try later.
      return { ok: false, code: "upstream" };
    } finally {
      clearTimeout(timer);
    }
  });
