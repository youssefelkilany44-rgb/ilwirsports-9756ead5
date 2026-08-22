/**
 * Golden Session — daily award hook.
 *
 * For each golden session that has ENDED (end_at < now, or start_at + 6h
 * < now when end_at is null), award +60 XP to each QR-verified attendee
 * by calling the EXISTING `award_xp(user, 60, 'golden_session', 'session',
 * session_id)`. We do NOT modify award_xp or any trigger.
 *
 * Dedup mechanism (verified with the live schema):
 *   `public.xp_events` has a UNIQUE partial index
 *   `xp_events_dedupe_idx (user_id, reason, ref_type, ref_id)
 *    WHERE ref_id IS NOT NULL`.
 *   `award_xp` inserts with `ON CONFLICT DO NOTHING`, so calling it
 *   twice for the same (user_id, 'golden_session', 'session', session_id)
 *   tuple is a no-op. Re-running this hook NEVER double-awards.
 *
 * QR-verified attendee = session_participants.status='attended' (set by
 * the QR check-in flow in `attendance.functions.ts` — mere joiners do
 * not qualify).
 *
 * Look-back: 14 days, to safely catch any session missed by a previous
 * run while staying idempotent thanks to the dedupe index.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";

const GOLDEN_XP = 60;

export const Route = createFileRoute("/api/public/hooks/golden-session-award")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
        const r = await requireCronAuth(ctx.request);
        if (r) return r;
        return handler();
      },
    },
  },
});

async function handler() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const now = new Date();
  const lookBack = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  // 1) Find ENDED golden sessions in the last 14 days
  const { data: sessions, error } = await supabaseAdmin
    .from("sessions")
    .select("id, start_at, end_at, status")
    .eq("is_golden", true)
    .neq("status", "cancelled")
    .gte("start_at", lookBack.toISOString())
    .limit(2000);

  if (error) {
    console.error("[golden-session-award] select sessions failed", error);
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  const ended = (sessions ?? []).filter((s) => {
    const endIso = s.end_at ?? null;
    const effectiveEnd = endIso
      ? new Date(endIso)
      : new Date(new Date(s.start_at).getTime() + 6 * 60 * 60 * 1000);
    return effectiveEnd.getTime() < now.getTime();
  });

  if (ended.length === 0) {
    return Response.json({ ok: true, sessions: 0, awarded: 0 });
  }

  let totalAwarded = 0;
  const perSession: Array<{ sessionId: string; attendees: number }> = [];

  for (const s of ended) {
    const { data: parts, error: pErr } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status")
      .eq("session_id", s.id)
      .eq("status", "attended");

    if (pErr) {
      console.error("[golden-session-award] participants failed", s.id, pErr);
      continue;
    }

    const attendees = parts ?? [];
    for (const p of attendees) {
      // Idempotent via xp_events_dedupe_idx UNIQUE
      // (user_id, reason, ref_type, ref_id).
      const { error: aErr } = await supabaseAdmin.rpc("award_xp", {
        _user_id: p.user_id,
        _amount: GOLDEN_XP,
        _reason: "golden_session",
        _ref_type: "session",
        _ref_id: s.id,
      });
      if (aErr) {
        console.error("[golden-session-award] award_xp failed", s.id, p.user_id, aErr);
        continue;
      }
      // Membership golden bonus: plus/pro/elite earn 1.5× total. Idempotent
      // (distinct 'golden_tier_bonus' reason) and non-fatal — a bonus failure
      // must never lose the base award. No-op for free members and, until the
      // 20260823140000 migration is applied, a no-op RPC (function absent).
      const { error: bErr } = await supabaseAdmin.rpc(
        "award_golden_session_tier_bonus" as never,
        { _user_id: p.user_id, _session_id: s.id, _base: GOLDEN_XP } as never,
      );
      if (bErr) {
        console.warn("[golden-session-award] tier bonus skipped", s.id, p.user_id, bErr.message);
      }
      totalAwarded++;
    }
    perSession.push({ sessionId: s.id, attendees: attendees.length });
  }

  return Response.json({
    ok: true,
    sessions: ended.length,
    awarded: totalAwarded,
    perSession,
  });
}
