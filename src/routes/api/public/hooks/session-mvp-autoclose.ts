/**
 * Auto-close MVP voting windows. Runs every 15 minutes via pg_cron.
 *
 * For every session where `mvp_voting_closes_at` has passed and
 * `mvp_resolved_at` is null, run the shared resolver. Zero-vote sessions
 * resolve with MVP = null (graceful — session is DONE on attendance alone).
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { _resolveSessionMvpInternal } from "@/lib/session-wrapup.functions";

export const Route = createFileRoute("/api/public/hooks/session-mvp-autoclose")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
        const auth = await requireCronAuth(ctx.request);
        if (auth) return auth;

        const nowIso = new Date().toISOString();
        const { data: due, error } = await supabaseAdmin
          .from("sessions")
          .select("id")
          .is("mvp_resolved_at", null)
          .not("mvp_voting_closes_at", "is", null)
          .lte("mvp_voting_closes_at", nowIso)
          .limit(200);
        if (error) {
          return new Response(
            JSON.stringify({ ok: false, error: error.message }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          );
        }

        let resolved = 0;
        let failed = 0;
        for (const row of (due ?? []) as Array<{ id: string }>) {
          try {
            await _resolveSessionMvpInternal(supabaseAdmin, {
              session_id: row.id,
              mvp_user_id: null,
              auto_close: true,
              caller_user_id: null,
            });
            resolved += 1;
          } catch (e) {
            failed += 1;
            console.warn("[mvp-autoclose] failed", row.id, (e as Error).message);
          }
        }

        return new Response(
          JSON.stringify({ ok: true, scanned: (due ?? []).length, resolved, failed }),
          { headers: { "Content-Type": "application/json" } },
        );
      },
    },
  },
});
