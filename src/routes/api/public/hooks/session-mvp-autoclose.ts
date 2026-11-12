/**
 * Auto-open and auto-close MVP voting windows. Runs every 15 minutes via pg_cron.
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
        const recentEndIso = new Date(Date.now() - 48 * 3_600_000).toISOString();

        // System-owned opening: no host action required. Every genuine ended,
        // non-cancelled session gets a window anchored to its actual end_at.
        // Older games are not reopened and no artificial ballots are created.
        const { data: recentlyEnded, error: openScanError } = await supabaseAdmin
          .from("sessions")
          .select("id,end_at,host_id,title")
          .is("mvp_resolved_at", null)
          .is("mvp_voting_closes_at", null)
          .neq("status", "cancelled")
          .gte("end_at", recentEndIso)
          .lte("end_at", nowIso)
          .order("end_at", { ascending: true })
          .limit(200);
        if (openScanError) {
          return new Response(JSON.stringify({ ok: false, error: "mvp_open_scan_failed" }), {
            status: 500, headers: { "Content-Type": "application/json" },
          });
        }

        let opened = 0;
        let openFailed = 0;
        for (const ended of (recentlyEnded ?? []) as Array<{ id: string; end_at: string; host_id: string | null; title: string | null }>) {
          const endMs = Date.parse(ended.end_at);
          if (!Number.isFinite(endMs)) { openFailed++; continue; }
          const closesAt = new Date(endMs + 48 * 3_600_000).toISOString();
          const { data: acquired, error: openError } = await supabaseAdmin
            .from("sessions")
            .update({ mvp_voting_closes_at: closesAt })
            .eq("id", ended.id)
            .is("mvp_resolved_at", null)
            .is("mvp_voting_closes_at", null)
            .select("id")
            .maybeSingle();
          if (openError) { openFailed++; continue; }
          if (!acquired) continue;
          opened++;
          // Idempotent invitation. Delivery respects member preferences and
          // never modifies attendance, bookings, votes or XP.
          try {
            const { data: joined } = await supabaseAdmin.from("session_participants")
              .select("user_id,status")
              .eq("session_id", ended.id)
              .in("status", ["joined", "attended"])
              .limit(500);
            const nominees = new Set((joined ?? [])
              .map((p: { user_id: string | null }) => p.user_id)
              .filter((id: string | null): id is string => !!id && id !== ended.host_id));
            if (nominees.size > 0) {
              const { notifyUsers } = await import("@/lib/notify.server");
              await notifyUsers({
                userIds: [...new Set([...(ended.host_id ? [ended.host_id] : []), ...nominees])],
                category: "sessions",
                title: "🏆 MVP voting is open",
                body: `Vote once for the teammate who stood out at ${ended.title ?? "your session"}. The winner is chosen automatically after 48 hours.`,
                url: `/sessions/${ended.id}/review`,
                dedupeKey: `mvp_open:${ended.id}`,
                source: "session-mvp-autoclose",
              });
            }
          } catch (e) {
            console.warn("[mvp-autoclose] invitation failed", ended.id, (e as Error).message);
          }
        }

        const { data: due, error } = await supabaseAdmin
          .from("sessions")
          .select("id")
          .is("mvp_resolved_at", null)
          .not("mvp_voting_closes_at", "is", null)
          .lte("mvp_voting_closes_at", nowIso)
          .limit(200);
        if (error) {
          return new Response(JSON.stringify({ ok: false, error: error.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }

        let resolved = 0;
        let failed = 0;
        for (const row of (due ?? []) as Array<{ id: string }>) {
          try {
            const outcome = await _resolveSessionMvpInternal(supabaseAdmin, {
              session_id: row.id,
              mvp_user_id: null,
              auto_close: true,
              caller_user_id: null,
            });
            if (outcome.ok) resolved += 1;
            else failed += 1;
          } catch (e) {
            failed += 1;
            console.warn("[mvp-autoclose] failed", row.id, (e as Error).message);
          }
        }

        return new Response(
          JSON.stringify({ ok: openFailed === 0 && failed === 0, opened, openFailed, scanned: (due ?? []).length, resolved, failed }),
          { headers: { "Content-Type": "application/json" } },
        );
      },
    },
  },
});
