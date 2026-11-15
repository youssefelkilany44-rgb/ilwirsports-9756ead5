/**
 * Public-session XP rollup for the authenticated recap.
 * Count actual immutable xp_events, not calculated candidate awards or review submissions.
 * Never expose actor names/IDs or infer attendance from joining or review XP.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { acceptedAttendanceUserIds } from "@/lib/sessions/attendance-verification";
import { publicPlayer, type ProfileProjection } from "@/lib/session-review/public-projections";

const input = z.object({ session_id: z.string().uuid() }).strict();
const ALLOWED_TYPES = ["session", "session_review", "mvp_vote", "mvp_win", "attendance"] as const;
type XpRow = { reason: string | null; ref_type: string | null; amount: number | null; user_id?: string };

const labels: Record<string,string> = {
  session_joined: "Joined the session · not attendance proof",
  session_hosted: "Hosted the session",
  review_submitted: "Submitted a review · not public verification",
  mvp_award: "MVP ballot participation",
  session_attended: "Attendance XP ledger · proof not inferred",
  attendance_verified: "Attendance XP ledger · proof not inferred",
};
export function summarizeRecapXp(rows: XpRow[]) {
  const grouped = new Map<string,{reason:string;count:number;xp:number}>();
  let totalXp = 0;
  for (const row of rows) {
    if (!ALLOWED_TYPES.includes(row.ref_type as (typeof ALLOWED_TYPES)[number])) continue;
    const amount=Number(row.amount);
    if (!Number.isSafeInteger(amount)) continue;
    totalXp+=amount;
    const reason=String(row.reason ?? "other");
    const name= row.ref_type==="mvp_win" ? "Verified MVP winner XP"
      : reason==="mvp_award" && row.ref_type==="mvp_vote" ? labels.mvp_award
      : labels[reason] ?? "Other session XP";
    const bucket=grouped.get(name) ?? {reason:name,count:0,xp:0};
    bucket.count++;bucket.xp+=amount;
    grouped.set(name,bucket);
  }
  return { totalXp,events:[...grouped.values()].sort((a,b)=>b.xp-a.xp) };
}

export function summarizePlayerXp(rows: XpRow[], profiles: ProfileProjection[], accepted = new Set<string>()) {
  const players = new Map<string, XpRow[]>();
  for (const row of rows) {
    const key = row.user_id ?? "anonymous";
    players.set(key, [...(players.get(key) ?? []), row]);
  }
  return [...players].map(([id, events]) => ({
    profile: publicPlayer(profiles.find(p => p.id === id)), acceptedAttendance: accepted.has(id), ...summarizeRecapXp(events),
  })).sort((a, b) => b.totalXp - a.totalXp);
}

export function authoritativeMvpXp(rows: XpRow[]) {
  return rows.filter(r => (r.reason === "mvp" && r.ref_type === "match")
    || (r.reason === "mvp_award" && r.ref_type === "mvp_win"))
    .reduce((total, r) => total + (Number.isSafeInteger(r.amount) ? Number(r.amount) : 0), 0);
}

export const getRecapXpActivity = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .inputValidator((d:unknown)=>input.parse(d))
  .handler(async({data})=>{
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const {data:session,error:sessionError}=await supabaseAdmin.from("sessions")
      .select("visibility").eq("id",data.session_id).maybeSingle();
    if(sessionError) throw new Error("recap_session_unavailable");
    if(session?.visibility!=="public") throw new Error("recap_not_public");
    const {data:rows,error}=await supabaseAdmin.from("xp_events")
      .select("reason,ref_type,amount,user_id").eq("ref_id",data.session_id)
      .in("ref_type",[...ALLOWED_TYPES]).limit(1001);
    if(error||!Array.isArray(rows)||rows.length>=1001) throw new Error("recap_xp_unavailable");
    const ids = [...new Set(rows.map(r => r.user_id))];
    const profiles = ids.length ? await supabaseAdmin.from("profiles")
      .select("id,is_public,display_name,avatar_url,display_tier").in("id", ids).eq("is_public", true) : { data: [], error: null };
    if (profiles.error) throw new Error("recap_xp_profiles_unavailable");
    const winnerLedger = await supabaseAdmin.from("xp_events").select("reason,ref_type,amount,user_id")
      .eq("ref_id", data.session_id).in("ref_type", ["match", "mvp_win"]).limit(1001);
    if (winnerLedger.error || !winnerLedger.data || winnerLedger.data.length >= 1001) throw new Error("mvp_ledger_unavailable");
    const proofs = await supabaseAdmin.from("attendance_proofs").select("user_id,decision,created_at").eq("session_id", data.session_id).limit(1001);
    if (proofs.error || !proofs.data || proofs.data.length >= 1001) throw new Error("recap_attendance_unavailable");
    return { ...summarizeRecapXp(rows), players: summarizePlayerXp(rows, profiles.data ?? [], acceptedAttendanceUserIds(proofs.data)),
      mvpWinnerXp: authoritativeMvpXp(winnerLedger.data) };
  });
