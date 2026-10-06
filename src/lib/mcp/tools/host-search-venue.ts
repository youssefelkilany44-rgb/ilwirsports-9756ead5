import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult } from "./_admin";
import { searchPlaces } from "@/lib/geocode.server";

/**
 * Spec 017 FR-017-21 — step 1 of creating a session from chat: find the venue.
 * Returns real map results only (Mapbox via the Lovable connector, OSM
 * fallback), each with a Google Maps link so the host can double-check.
 */
export default defineTool({
  name: "host_search_venue",
  title: "Host: find the venue on the map",
  description:
    "Step 1 of creating a session. Search a venue or address (e.g. 'Arena Futsal Bukit Jalil'). Returns up to 5 real map results with name, address, coordinates and a maps link. ALWAYS show the top results to the user and ask 'Is this the location?' before using a result's lat/lng in host_create_session. Never guess coordinates and never pick a result the user did not confirm.",
  inputSchema: {
    query: z.string().trim().min(3).max(200),
    country: z.string().length(2).optional().describe("ISO country code, default MY."),
    near_lat: z.number().min(-90).max(90).optional(),
    near_lng: z.number().min(-180).max(180).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to ILWIR first.", "unauthenticated");
    const near =
      typeof input.near_lat === "number" && typeof input.near_lng === "number"
        ? { lat: input.near_lat, lng: input.near_lng }
        : undefined;
    const { provider, hits } = await searchPlaces(input.query, {
      country: input.country?.toUpperCase(),
      near,
      limit: 5,
    });
    if (!hits.length) {
      return jsonResult(
        {
          provider,
          results: [],
          next_step:
            "No match. Ask the user for a more specific name or the full address (street, area, city), then search again.",
        },
        "venue_search",
      );
    }
    return jsonResult(
      {
        provider,
        results: hits.map((h, i) => ({ option: i + 1, ...h })),
        next_step:
          "Show these options with their maps_url and ask: 'Is this the location?' Only after the user confirms one, pass its name/address/lat/lng to host_create_session.",
      },
      "venue_search",
    );
  },
});
