import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";

/**
 * Guarded CI smoke endpoint — proves the bundled app can reach the database
 * and read seeded rows. It uses the service-role client, so it is not public:
 * callers must send `Authorization: Bearer <SEED_SMOKE_SECRET>` and the
 * endpoint answers 404 when the secret is not configured or does not match
 * (nothing about the service-role path is reachable anonymously).
 *
 * Returns a stable, RLS-safe projection of public.sports + a row-count
 * sentinel. Service-role admin client is imported lazily inside the handler
 * after the guard so server-only imports stay out of the client bundle.
 */
function seedSmokeAuthorized(request: Request): boolean {
  const expected = process.env.SEED_SMOKE_SECRET;
  if (!expected) return false;
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  const presented = match?.[1]?.trim();
  if (!presented) return false;
  const a = Buffer.from(presented);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const Route = createFileRoute("/api/public/seed-smoke")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!seedSmokeAuthorized(request)) {
          return new Response("Not Found", { status: 404 });
        }
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data, error, count } = await supabaseAdmin
            .from("sports")
            .select("slug,name", { count: "exact" })
            .order("slug", { ascending: true })
            .limit(5);

          if (error) {
            return Response.json(
              { ok: false, stage: "select", error: error.message },
              { status: 503, headers: { "cache-control": "no-store" } },
            );
          }

          return Response.json(
            {
              ok: true,
              count: count ?? data?.length ?? 0,
              sample: data ?? [],
              timestamp: new Date().toISOString(),
            },
            { headers: { "cache-control": "no-store" } },
          );
        } catch (e) {
          return Response.json(
            { ok: false, stage: "exception", error: String(e) },
            { status: 503, headers: { "cache-control": "no-store" } },
          );
        }
      },
    },
  },
});
