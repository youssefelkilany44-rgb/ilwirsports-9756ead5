import { createFileRoute } from "@tanstack/react-router";

/**
 * Public CI smoke endpoint — proves the bundled app can reach the database
 * and read seeded rows. Designed for the build-smoke job:
 *   1. CI seeds a known row into `sports` (idempotent).
 *   2. CI hits /api/public/seed-smoke and asserts the seed slug appears.
 *   3. Deep-link Playwright fetches the same payload from inside the page
 *      to prove the bundled client can also reach it.
 *
 * Returns a stable, RLS-safe projection of public.sports + a row-count
 * sentinel. Service-role admin client is used inside the handler to keep
 * server-only imports out of the client bundle.
 */
export const Route = createFileRoute("/api/public/seed-smoke")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { supabaseAdmin } = await import(
            "@/integrations/supabase/client.server"
          );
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
