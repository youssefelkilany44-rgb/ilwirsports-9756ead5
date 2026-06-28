/**
 * RSVP (Smart Attendance Assurance) — server functions.
 *
 * Extends the existing session_participants lifecycle with a confirmation
 * state separate from join state. A joined player is 'pending' until they
 * RSVP. The auto-reminder cron (session-reminders.ts) targets ONLY pending
 * participants from T-3h onward, so confirmed players stop getting pinged.
 *
 * On `setRsvp({status:'out'})` we reuse the same waitlist-promotion flow
 * as cancelParticipation so a freed spot fills immediately.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const SetRsvpInput = z.object({
  session_id: z.string().uuid(),
  status: z.enum(["in", "late", "out"]),
  eta_min: z.number().int().min(0).max(180).optional().nullable(),
});

export const setRsvp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof SetRsvpInput>) => SetRsvpInput.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: row, error: rowErr } = await admin
      .from("session_participants")
      .select("status, moderation_status, rsvp_status, rsvp_eta_min")
      .eq("session_id", data.session_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (rowErr) throw new Error(rowErr.message);
    if (!row) return { ok: false, error: "NOT_PARTICIPANT" as const };
    if (row.moderation_status && row.moderation_status !== "active") {
      return { ok: false, error: "MODERATED" as const };
    }
    if (row.status !== "joined" && row.status !== "attended") {
      return { ok: false, error: "NOT_JOINED" as const };
    }

    const prevStatus = (row.rsvp_status as string) ?? "pending";
    const patch: Record<string, unknown> = {
      rsvp_status: data.status,
      rsvp_eta_min: data.status === "late" ? (data.eta_min ?? null) : null,
      rsvp_at: new Date().toISOString(),
    };

    const { error: updErr } = await admin
      .from("session_participants")
      .update(patch)
      .eq("session_id", data.session_id)
      .eq("user_id", userId);
    if (updErr) throw new Error(updErr.message);

    // Audit trail: append every RSVP transition to session_change_log so the
    // host can see who replied (and when) without exposing raw DB tables.
    try {
      const newLabel =
        data.status === "late" && data.eta_min
          ? `late · ~${data.eta_min}m`
          : data.status;
      await admin.from("session_change_log").insert({
        session_id: data.session_id,
        actor_id: userId,
        field: "rsvp",
        prev_value: prevStatus,
        new_value: newLabel,
        summary: `RSVP changed: ${prevStatus} → ${newLabel}`,
        priority: data.status === "out" ? "medium" : "low",
      } as any);
    } catch {
      /* best-effort audit; never block the RSVP */
    }


    // 'out' frees a real seat → cancel the participant row and promote the
    // top waitlister (mirrors cancelParticipation's path).
    let promotedUserId: string | null = null;
    if (data.status === "out") {
      const { data: sess } = await admin
        .from("sessions")
        .select("capacity, title")
        .eq("id", data.session_id)
        .maybeSingle();

      await admin
        .from("session_participants")
        .update({ status: "cancelled" })
        .eq("session_id", data.session_id)
        .eq("user_id", userId);

      const cap = sess?.capacity ?? null;
      if (cap && cap > 0) {
        const { count: takenCount } = await admin
          .from("session_participants")
          .select("user_id", { count: "exact", head: true })
          .eq("session_id", data.session_id)
          .in("status", ["joined", "attended"]);
        if (typeof takenCount === "number" && takenCount < cap) {
          const { data: nextRow } = await admin
            .from("session_participants")
            .select("user_id")
            .eq("session_id", data.session_id)
            .eq("status", "waitlist")
            .order("joined_at", { ascending: true, nullsFirst: false })
            .limit(1)
            .maybeSingle();
          if (nextRow?.user_id) {
            const { error: promErr } = await admin
              .from("session_participants")
              .update({ status: "joined" })
              .eq("session_id", data.session_id)
              .eq("user_id", nextRow.user_id)
              .eq("status", "waitlist");
            if (!promErr) {
              promotedUserId = nextRow.user_id;
              try {
                await admin.rpc("enqueue_notification", {
                  _user_id: nextRow.user_id,
                  _category: "session_reminder",
                  _type: "waitlist_promoted",
                  _title: `A spot opened in ${sess?.title ?? "your session"} — you're in!`,
                  _body: "Tap to confirm you're coming.",
                  _link: `/sessions/${data.session_id}`,
                  _dedup_key: `waitlist-promote:${data.session_id}:${nextRow.user_id}`,
                  _priority: 8,
                });
              } catch {
                /* best-effort */
              }
            }
          }
        }
      }
    }

    return { ok: true, status: data.status, promotedUserId };
  });

export interface RsvpFace {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  tier: string | null;
  rsvp_eta_min: number | null;
}
export interface RsvpSummary {
  counts: { in: number; late: number; out: number; pending: number; total: number };
  capacity: number | null;
  min_confirmed: number | null;
  buckets: { in: RsvpFace[]; late: RsvpFace[]; out: RsvpFace[]; pending: RsvpFace[] };
}

export const getSessionRsvpSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }): Promise<RsvpSummary> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: sess } = await admin
      .from("sessions")
      .select("capacity, min_confirmed")
      .eq("id", data.session_id)
      .maybeSingle();

    const { data: parts } = await admin
      .from("session_participants")
      .select("user_id, status, moderation_status, rsvp_status, rsvp_eta_min")
      .eq("session_id", data.session_id);

    const joined = (parts ?? []).filter(
      (p: any) =>
        (p.status === "joined" || p.status === "attended") &&
        (!p.moderation_status || p.moderation_status === "active"),
    );
    const ids = joined.map((p: any) => p.user_id).filter(Boolean);

    let profiles = new Map<string, any>();
    if (ids.length > 0) {
      const { data: profs } = await admin
        .from("profiles")
        .select("id, display_name, avatar_url, tier")
        .in("id", ids);
      profiles = new Map((profs ?? []).map((p: any) => [p.id, p]));
    }

    const buckets: RsvpSummary["buckets"] = {
      in: [],
      late: [],
      out: [],
      pending: [],
    };
    for (const p of joined) {
      const prof = profiles.get(p.user_id) ?? {};
      const key = (p.rsvp_status ?? "pending") as keyof RsvpSummary["buckets"];
      if (!buckets[key]) continue;
      buckets[key].push({
        user_id: p.user_id,
        display_name: prof.display_name ?? null,
        avatar_url: prof.avatar_url ?? null,
        tier: prof.tier ?? null,
        rsvp_eta_min: p.rsvp_eta_min ?? null,
      });
    }

    return {
      counts: {
        in: buckets.in.length,
        late: buckets.late.length,
        out: buckets.out.length,
        pending: buckets.pending.length,
        total: joined.length,
      },
      capacity: sess?.capacity ?? null,
      min_confirmed: sess?.min_confirmed ?? null,
      buckets,
    };
  });
