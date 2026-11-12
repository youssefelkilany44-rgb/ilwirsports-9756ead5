/**
 * Golden Session — global daily award worker.
 *
 * Uses the server-only attendance eligibility RPC. Genuine QR check-ins AND
 * joined non-host members' review-attested attendance count exactly once;
 * guests, hosts, mere RSVPs, hidden reviews and cancelled sessions never
 * qualify. XP is awarded using the existing idempotent award_xp ledger.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";

const GOLDEN_XP = 60;
const BATCH = 200;
const PAGE_SIZE = 500;
const MAX_PAGES = 40;
type GoldenSession = { id: string; start_at: string; end_at: string | null; status: string };
type EligibleAttendee = { session_id: string; user_id: string; attendance_source: "qr" | "review" };

export const Route = createFileRoute("/api/public/hooks/golden-session-award")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
        const unauthorized = await requireCronAuth(ctx.request);
        if (unauthorized) return unauthorized;
        return awardGoldenSessions();
      },
    },
  },
});

async function awardGoldenSessions() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const lookBack = new Date(now.getTime() - 14 * 86400000);

  const all: GoldenSession[] = [];
  let exhausted = false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await supabaseAdmin
      .from("sessions")
      .select("id,start_at,end_at,status")
      .eq("is_golden", true)
      .neq("status", "cancelled")
      .gte("start_at", lookBack.toISOString())
      .order("start_at", { ascending: true })
      .order("id", { ascending: true })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (error) {
      console.error("[golden-session-award] sessions query failed", error);
      return Response.json({ ok: false, error: "golden_sessions_unavailable" }, { status: 503 });
    }
    const batch = (data ?? []) as GoldenSession[];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) {
      exhausted = true;
      break;
    }
  }
  if (!exhausted) {
    console.error("[golden-session-award] global coverage cap hit", all.length);
    return Response.json({ ok: false, error: "golden_award_coverage_incomplete" }, { status: 503 });
  }

  const ended = all.filter((s) => {
    const effectiveEnd = s.end_at ? new Date(s.end_at).getTime()
      : new Date(s.start_at).getTime() + 6 * 60 * 60 * 1000;
    return effectiveEnd <= now.getTime();
  });
  if (!ended.length) {
    return Response.json({ ok: true, sessions: 0, eligible: 0, processed: 0, failed: 0 });
  }

  const eligibleBySession = new Map<string, Map<string, EligibleAttendee>>();
  for (let i = 0; i < ended.length; i += BATCH) {
    const ids = ended.slice(i, i + BATCH).map((s) => s.id);
    // Service-only RPC enforces actual joined membership / QR provenance in SQL.
    const { data: rows, error: eligibilityError } = await supabaseAdmin
      .rpc("golden_session_eligible_attendees" as never, { _session_ids: ids } as never);
    if (eligibilityError) {
      console.error("[golden-session-award] eligibility unavailable", eligibilityError);
      return Response.json({ ok: false, error: "golden_eligibility_unavailable" }, { status: 503 });
    }
    for (const entry of (rows ?? []) as EligibleAttendee[]) {
      if (!ids.includes(entry.session_id) || !entry.user_id) continue;
      if (!eligibleBySession.has(entry.session_id)) eligibleBySession.set(entry.session_id, new Map());
      eligibleBySession.get(entry.session_id)!.set(entry.user_id, entry);
    }
  }

  let processed = 0;
  let failed = 0;
  let bonusesFailed = 0;
  let eligible = 0;
  const perSession: Array<{ sessionId: string; eligible: number; processed: number }> = [];
  for (const session of ended) {
    const attendees = [...(eligibleBySession.get(session.id)?.values() ?? [])];
    let processedHere = 0;
    eligible += attendees.length;
    for (const member of attendees) {
      // award_xp is idempotent via xp_events_dedupe_idx for this session + user.
      // It is intentionally safe when the daily cron repeats after a timeout.
      const { error: awardError } = await supabaseAdmin.rpc("award_xp", {
        _user_id: member.user_id,
        _amount: GOLDEN_XP,
        _reason: "golden_session",
        _ref_type: "session",
        _ref_id: session.id,
      });
      if (awardError) {
        failed++;
        console.error("[golden-session-award] base XP failed", session.id, awardError.message);
        continue;
      }
      processed++;
      processedHere++;
      // Plus/Pro/Elite receive +50% under the existing idempotent tier RPC.
      const { error: bonusError } = await supabaseAdmin.rpc(
        "award_golden_session_tier_bonus" as never,
        { _user_id: member.user_id, _session_id: session.id, _base: GOLDEN_XP } as never,
      );
      if (bonusError) {
        bonusesFailed++;
        console.error("[golden-session-award] tier bonus failed", session.id, bonusError.message);
      }
    }
    perSession.push({ sessionId: session.id, eligible: attendees.length, processed: processedHere });
  }
  const ok = failed === 0 && bonusesFailed === 0;
  return Response.json({
    ok, sessions: ended.length, eligible, processed, failed, bonusesFailed, perSession,
    note: "processed may include idempotent no-op calls; do not interpret it as newly granted XP",
  }, { status: ok ? 200 : 503 });
}
