/**
 * Host-facing Smart Attendance utilities:
 *  - updateSessionAttendanceSettings  → host knobs (min_confirmed, auto-release)
 *  - getRsvpAuditTrail                → who RSVP'd what and when (host/organizers)
 *  - getRosterReliability             → lightweight DIS-derived reliability
 *    bucket per roster user, computed from the same joined/attended/no-show
 *    signal the canonical reputation engine uses. NOT a re-implementation of
 *    reputation — just the single axis we surface as a roster badge.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { deriveParticipantAuditEntries } from "@/lib/rsvp-audit-derive";

// ── Host settings ──────────────────────────────────────────────────────────

const UpdateSettingsInput = z.object({
  session_id: z.string().uuid(),
  min_confirmed: z.number().int().min(0).max(500).nullable(),
  auto_release_unconfirmed: z.boolean(),
});

export const updateSessionAttendanceSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof UpdateSettingsInput>) => UpdateSettingsInput.parse(d))
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context as any;

    const { data: sess, error: sErr } = await supabase
      .from("sessions")
      .select("id, host_id, capacity, min_confirmed, auto_release_unconfirmed")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sErr) throw new Error(sErr.message);
    if (!sess) return { ok: false, error: "NOT_FOUND" as const };
    if (sess.host_id !== userId) return { ok: false, error: "FORBIDDEN" as const };
    if (
      typeof data.min_confirmed === "number" &&
      sess.capacity &&
      data.min_confirmed > sess.capacity
    ) {
      return { ok: false, error: "OVER_CAPACITY" as const };
    }

    const { error: updErr } = await supabase
      .from("sessions")
      .update({
        min_confirmed: data.min_confirmed,
        auto_release_unconfirmed: data.auto_release_unconfirmed,
      } as any)
      .eq("id", data.session_id);
    if (updErr) throw new Error(updErr.message);

    // Audit trail: any host change feeds the same change-log surface.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const admin = supabaseAdmin as any;
      const rows: any[] = [];
      if ((sess.min_confirmed ?? null) !== data.min_confirmed) {
        rows.push({
          session_id: data.session_id,
          actor_id: userId,
          field: "min_confirmed",
          prev_value: sess.min_confirmed?.toString() ?? null,
          new_value: data.min_confirmed?.toString() ?? null,
          summary: `Playable minimum set to ${data.min_confirmed ?? "auto"}`,
          priority: "low",
        });
      }
      if (Boolean(sess.auto_release_unconfirmed) !== Boolean(data.auto_release_unconfirmed)) {
        rows.push({
          session_id: data.session_id,
          actor_id: userId,
          field: "auto_release_unconfirmed",
          prev_value: String(Boolean(sess.auto_release_unconfirmed)),
          new_value: String(data.auto_release_unconfirmed),
          summary: data.auto_release_unconfirmed
            ? "Auto-release of unconfirmed seats turned ON"
            : "Auto-release of unconfirmed seats turned OFF",
          priority: "medium",
        });
      }
      if (rows.length > 0) await admin.from("session_change_log").insert(rows);
    } catch {
      /* best-effort */
    }

    return { ok: true };
  });

// ── Audit trail ────────────────────────────────────────────────────────────

export interface RsvpAuditEntry {
  id: string;
  actor_id: string;
  actor_name: string | null;
  actor_avatar: string | null;
  field: string;
  prev_value: string | null;
  new_value: string | null;
  summary: string;
  created_at: string;
}

export const getRsvpAuditTrail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }): Promise<RsvpAuditEntry[]> => {
    const { userId, supabase } = context as any;

    // Host or organizer of the session can view.
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!sess) return [];
    let allowed = sess.host_id === userId;
    if (!allowed) {
      const { data: org } = await supabase
        .from("session_scorekeepers")
        .select("user_id")
        .eq("session_id", data.session_id)
        .eq("user_id", userId)
        .maybeSingle();
      allowed = !!org;
    }
    if (!allowed) return [];

    const { data: rows, error } = await supabase
      .from("session_change_log")
      .select("id, actor_id, field, prev_value, new_value, summary, created_at")
      .eq("session_id", data.session_id)
      .in("field", ["rsvp", "min_confirmed", "auto_release_unconfirmed"])
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);

    // 24 Dec E2E: join/leave never wrote a session_change_log row, so a
    // session where someone joined and left showed "No RSVP activity yet."
    // Derive trail entries from session_participants for participants with no
    // logged rsvp event. Read with the admin client after the host/organizer
    // check above (an organizer is not the host and RLS would hide the roster).
    let participantRows: any[] = [];
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: parts } = await (supabaseAdmin as any)
        .from("session_participants")
        .select("id, user_id, status, joined_at")
        .eq("session_id", data.session_id);
      participantRows = parts ?? [];
    } catch {
      /* best-effort: the logged trail still renders without the derived entries */
    }
    const loggedRsvpActorIds = new Set(
      ((rows ?? []) as any[]).filter((r) => r.field === "rsvp").map((r) => r.actor_id),
    );
    const derived = deriveParticipantAuditEntries(participantRows, loggedRsvpActorIds);
    const merged = [
      ...((rows ?? []) as any[]).map((r) => ({
        id: r.id as string,
        actor_id: r.actor_id as string,
        field: r.field as string,
        prev_value: (r.prev_value ?? null) as string | null,
        new_value: (r.new_value ?? null) as string | null,
        summary: (r.summary ?? "") as string,
        created_at: r.created_at as string,
      })),
      ...derived,
    ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const ids = Array.from(new Set(merged.map((r) => r.actor_id).filter(Boolean)));
    let profMap = new Map<string, any>();
    if (ids.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url")
        .in("id", ids);
      profMap = new Map((profs ?? []).map((p: any) => [p.id, p]));
    }

    return merged.slice(0, 200).map((r) => {
      const p = profMap.get(r.actor_id);
      return {
        id: r.id,
        actor_id: r.actor_id,
        actor_name: p?.display_name ?? null,
        actor_avatar: p?.avatar_url ?? null,
        field: r.field,
        prev_value: r.prev_value,
        new_value: r.new_value,
        summary: r.summary,
        created_at: r.created_at,
      } satisfies RsvpAuditEntry;
    });
  });

// ── Roster reliability (DIS-axis only, batched) ────────────────────────────

export type ReliabilityBucket = "great" | "good" | "risk" | "new";
export interface RosterReliabilityRow {
  user_id: string;
  bucket: ReliabilityBucket;
  attended: number;
  joined: number;
  noShows: number;
  label: string; // short, human-friendly chip text
}

const RosterInput = z.object({
  user_ids: z.array(z.string().uuid()).min(1).max(50),
});

export const getRosterReliability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof RosterInput>) => RosterInput.parse(d))
  .handler(async ({ data, context }): Promise<RosterReliabilityRow[]> => {
    const { supabase } = context as any;
    const since = new Date(Date.now() - 60 * 86400_000).toISOString();

    // One batched query → aggregate in JS. RLS keeps it scoped; we only read
    // attendance lifecycle columns, no PII.
    const { data: parts } = await supabase
      .from("session_participants")
      .select("user_id, status, joined_at, attended_at")
      .in("user_id", data.user_ids)
      .gte("joined_at", since)
      .limit(5000);

    const byUser = new Map<string, { joined: number; attended: number; noShows: number }>();
    for (const id of data.user_ids) byUser.set(id, { joined: 0, attended: 0, noShows: 0 });
    for (const p of (parts ?? []) as any[]) {
      const row = byUser.get(p.user_id);
      if (!row) continue;
      // Count anything they committed to (joined or attended) in the window.
      if (p.status === "joined" || p.status === "attended") {
        row.joined += 1;
        if (p.status === "attended" || p.attended_at) row.attended += 1;
        else if (p.status === "joined" && p.joined_at) {
          // "joined but never attended" past the session start = no-show signal
          // We can't see start_at here without another join; treat the
          // deficit at aggregate level instead (see below).
        }
      }
    }

    const out: RosterReliabilityRow[] = [];
    for (const [user_id, r] of byUser.entries()) {
      const noShows = Math.max(0, r.joined - r.attended);
      let bucket: ReliabilityBucket;
      let label: string;
      if (r.joined < 3) {
        bucket = "new";
        label = "New";
      } else {
        const rate = r.attended / r.joined;
        if (rate >= 0.9 && noShows === 0) {
          bucket = "great";
          label = "Always on time";
        } else if (rate >= 0.7) {
          bucket = "good";
          label = "Reliable";
        } else {
          bucket = "risk";
          label = `${noShows} no-show${noShows === 1 ? "" : "s"}`;
        }
      }
      out.push({ user_id, bucket, attended: r.attended, joined: r.joined, noShows, label });
    }
    return out;
  });
