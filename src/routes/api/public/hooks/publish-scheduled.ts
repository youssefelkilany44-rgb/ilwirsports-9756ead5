/**
 * Cron hook — promotes `scheduled` articles to `published` once their
 * published_at time has elapsed. Called by pg_cron (see scheduled
 * promotions setup). Sport-agnostic: runs the same logic across every
 * sport_slug / country_code, no priority.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const Route = createFileRoute("/api/public/hooks/publish-scheduled")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;
        const nowIso = new Date().toISOString();
        const { data, error } = await supabaseAdmin
          .from("articles")
          .update({ status: "published" })
          .eq("status", "scheduled")
          .lte("published_at", nowIso)
          .select("id, slug");
        if (error) {
          return new Response(
            JSON.stringify({ ok: false, error: error.message }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          );
        }
        return Response.json({
          ok: true,
          promoted: data?.length ?? 0,
          slugs: (data ?? []).map((r: any) => r.slug),
          at: nowIso,
        });
      },
    },
  },
});
