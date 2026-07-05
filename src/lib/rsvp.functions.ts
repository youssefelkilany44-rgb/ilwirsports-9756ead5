/**
 * RSVP (Smart Attendance Assurance) — server functions.
 *
 * Extends the existing session_participants lifecycle with a confirmation
 * state separate from join state. A joined player is 'pending' until they
 * RSVP. The auto-reminder cron (session-reminders.ts) targets ONLY pending
 * participants from T-3h onward; the T-60m re-confirm targets confirmed
 * players who have NOT yet set reconfirmed_at (the "on my way" tap).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PrayerName } from "@/lib/prayer-times.functions";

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

    let promotedUserId: string | null = null;
    if (data.status === "out") {
      const { data: sess } = await admin
        .from("sessions")
        .select("capacity, title")
        .eq("id", data.session_id)
        .maybeSingle();

      await admin
        .from("session_participants")
        .update({ status: "left" })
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

/**
 * setEnRoute — the "I'm on my way" tap.
 *
 * Confirmed players (rsvp_status in 'in' | 'late') flip reconfirmed_at to now.
 * This is the second/final touch they get from the reminder engine; once it's
 * set, T-60m re-confirm pushes go silent for them.
 */
export const setEnRoute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: row, error: rowErr } = await admin
      .from("session_participants")
      .select("status, moderation_status, rsvp_status, reconfirmed_at")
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
    if (row.rsvp_status !== "in" && row.rsvp_status !== "late") {
      return { ok: false, error: "NOT_CONFIRMED" as const };
    }

    const nowIso = new Date().toISOString();
    if (!row.reconfirmed_at) {
      const { error: updErr } = await admin
        .from("session_participants")
        .update({ reconfirmed_at: nowIso } as any)
        .eq("session_id", data.session_id)
        .eq("user_id", userId);
      if (updErr) throw new Error(updErr.message);
      try {
        await admin.from("session_change_log").insert({
          session_id: data.session_id,
          actor_id: userId,
          field: "rsvp",
          prev_value: "confirmed",
          new_value: "en_route",
          summary: "Player on the way",
          priority: "low",
        } as any);
      } catch {
        /* best-effort */
      }
    }

    return { ok: true, reconfirmed_at: row.reconfirmed_at ?? nowIso };
  });

export interface RsvpFace {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  tier: string | null;
  rsvp_eta_min: number | null;
  reconfirmed_at?: string | null;
}
export interface RsvpSummary {
  counts: {
    in: number;
    late: number;
    out: number;
    pending: number;
    /** Confirmed AND reconfirmed (tapped "I'm on my way"). */
    en_route: number;
    /** Said yes but hasn't reconfirmed — at risk of flaking. */
    confirmed_not_reconfirmed: number;
    total: number;
  };
  capacity: number | null;
  min_confirmed: number | null;
  /** True when (in + late + en_route) >= min_confirmed. */
  ready: boolean;
  buckets: {
    in: RsvpFace[];
    late: RsvpFace[];
    out: RsvpFace[];
    pending: RsvpFace[];
    en_route: RsvpFace[];
    confirmed_not_reconfirmed: RsvpFace[];
  };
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
      .select(
        "user_id, status, moderation_status, rsvp_status, rsvp_eta_min, reconfirmed_at",
      )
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
        .select("id, display_name, avatar_url, display_tier")
        .in("id", ids);
      profiles = new Map((profs ?? []).map((p: any) => [p.id, p]));
    }

    const buckets: RsvpSummary["buckets"] = {
      in: [],
      late: [],
      out: [],
      pending: [],
      en_route: [],
      confirmed_not_reconfirmed: [],
    };
    for (const p of joined) {
      const prof = profiles.get(p.user_id) ?? {};
      const face: RsvpFace = {
        user_id: p.user_id,
        display_name: prof.display_name ?? null,
        avatar_url: prof.avatar_url ?? null,
        tier: prof.display_tier ?? null,
        rsvp_eta_min: p.rsvp_eta_min ?? null,
        reconfirmed_at: p.reconfirmed_at ?? null,
      };
      const key = (p.rsvp_status ?? "pending") as
        | "in"
        | "late"
        | "out"
        | "pending";
      if (key === "in" || key === "late" || key === "out" || key === "pending") {
        buckets[key].push(face);
      }
      if ((key === "in" || key === "late") && p.reconfirmed_at) {
        buckets.en_route.push(face);
      } else if (key === "in" || key === "late") {
        buckets.confirmed_not_reconfirmed.push(face);
      }
    }

    const confirmedCount = buckets.in.length + buckets.late.length;
    const minC = sess?.min_confirmed ?? null;
    const ready = minC != null ? confirmedCount >= minC : false;

    return {
      counts: {
        in: buckets.in.length,
        late: buckets.late.length,
        out: buckets.out.length,
        pending: buckets.pending.length,
        en_route: buckets.en_route.length,
        confirmed_not_reconfirmed: buckets.confirmed_not_reconfirmed.length,
        total: joined.length,
      },
      capacity: sess?.capacity ?? null,
      min_confirmed: minC,
      ready,
      buckets,
    };
  });

export interface VenuePrayerContext {
  prayer: PrayerName | null;
  label: string | null;
  time: string | null; // HH:mm
  before_kickoff: boolean;
  venue_name: string | null;
  reason?: "no_venue" | "no_coords" | "unavailable" | null;
  /** Minutes between the prayer time and kickoff (positive = prayer first). */
  minutes_before_kickoff?: number | null;
  /** Which reminder window this context will be injected into, if any. */
  matched_reminder_window?: "T-90m" | "T-60m" | "T-45m" | null;
  /** Minutes from now until kickoff (negative = already started). */
  minutes_until_kickoff?: number | null;
}

/**
 * getVenuePrayerContext — reuses prayer-times.functions.ts (Aladhan).
 *
 * Returns the most relevant fard prayer (Maghrib/Isha preferred) whose time
 * falls within the 6h window BEFORE kickoff at the session's venue. Used
 * for prayer-aware reminder copy and the session-detail prayer banner.
 */
export const getVenuePrayerContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }): Promise<VenuePrayerContext> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: sess } = await admin
      .from("sessions")
      .select("start_at, lat, lng, venue_id")
      .eq("id", data.session_id)
      .maybeSingle();

    if (!sess?.start_at) {
      return {
        prayer: null,
        label: null,
        time: null,
        before_kickoff: false,
        venue_name: null,
        reason: "no_venue",
      };
    }

    let lat: number | null = (sess as any).lat ?? null;
    let lng: number | null = (sess as any).lng ?? null;
    let venueName: string | null = null;
    if (sess.venue_id) {
      const { data: v } = await admin
        .from("venues")
        .select("name, lat, lng")
        .eq("id", sess.venue_id)
        .maybeSingle();
      if (v) {
        venueName = v.name ?? null;
        if (lat == null && typeof v.lat === "number") lat = v.lat;
        if (lng == null && typeof v.lng === "number") lng = v.lng;
      }
    }
    if (typeof lat !== "number" || typeof lng !== "number") {
      return {
        prayer: null,
        label: null,
        time: null,
        before_kickoff: false,
        venue_name: venueName,
        reason: "no_coords",
      };
    }

    const start = new Date(sess.start_at);

    // Batch 1D+ FINAL: use the SERVER-side canonical composer directly
    // (import here to keep this out of client bundles). Never route through
    // another server-fn RPC stub — that leaves the callee out of the
    // per-request manifest and fails in production.
    let result: Awaited<ReturnType<typeof import("@/lib/prayer-canonical.server")["composeCanonicalTimings"]>>;
    try {
      const { composeCanonicalTimings } = await import("@/lib/prayer-canonical.server");
      result = await composeCanonicalTimings({ lat, lng, at: start });
    } catch {
      return {
        prayer: null,
        label: null,
        time: null,
        before_kickoff: false,
        venue_name: venueName,
        reason: "unavailable",
      };
    }

    // Build absolute Date for each prayer (interpret HH:mm in venue-local
    // time on the canonical composer's returned date).
    const kickoff = start.getTime();
    const sixHoursMs = 6 * 60 * 60_000;
    const LABELS_R: Record<PrayerName, string> = {
      fajr: "Fajr", dhuhr: "Dhuhr", asr: "Asr", maghrib: "Maghrib", isha: "Isha",
    };
    const prayerList: Array<{ key: PrayerName; label: string; time: string }> = [
      { key: "fajr", label: LABELS_R.fajr, time: result.timings.Fajr },
      { key: "dhuhr", label: LABELS_R.dhuhr, time: result.timings.Dhuhr },
      { key: "asr", label: LABELS_R.asr, time: result.timings.Asr },
      { key: "maghrib", label: LABELS_R.maghrib, time: result.timings.Maghrib },
      { key: "isha", label: LABELS_R.isha, time: result.timings.Isha },
    ];
    const candidates: Array<{ key: PrayerName; label: string; time: string; dt: number }> = [];
    for (const p of prayerList) {
      const [hh, mm] = (p.time ?? "").split(":").map((n: string) => parseInt(n, 10));
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
      const dt = new Date(start);
      dt.setHours(hh, mm, 0, 0);
      candidates.push({ key: p.key, label: p.label, time: p.time, dt: dt.getTime() });
    }
    // Prefer Maghrib/Isha if within window; otherwise the closest fard
    // before kickoff (within 6h).
    const inWindow = candidates.filter(
      (c) => c.dt <= kickoff && kickoff - c.dt <= sixHoursMs,
    );
    const preferred =
      inWindow.find((c) => c.key === "maghrib" || c.key === "isha") ??
      inWindow.sort((a, b) => b.dt - a.dt)[0] ??
      null;

    const minsUntilKickoff = Math.round((kickoff - Date.now()) / 60_000);
    const matchedWindow: VenuePrayerContext["matched_reminder_window"] =
      minsUntilKickoff <= 50 && minsUntilKickoff >= 30
        ? "T-45m"
        : minsUntilKickoff <= 75 && minsUntilKickoff > 50
          ? "T-60m"
          : minsUntilKickoff <= 105 && minsUntilKickoff > 75
            ? "T-90m"
            : null;

    if (!preferred) {
      return {
        prayer: null,
        label: null,
        time: null,
        before_kickoff: false,
        venue_name: venueName,
        minutes_before_kickoff: null,
        matched_reminder_window: matchedWindow,
        minutes_until_kickoff: minsUntilKickoff,
      };
    }
    return {
      prayer: preferred.key,
      label: preferred.label,
      time: preferred.time,
      before_kickoff: true,
      venue_name: venueName,
      minutes_before_kickoff: Math.round((kickoff - preferred.dt) / 60_000),
      matched_reminder_window: matchedWindow,
      minutes_until_kickoff: minsUntilKickoff,
    };
  });
