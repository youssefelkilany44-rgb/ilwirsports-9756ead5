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
import type { JakimZone, PrayerMethod } from "@/lib/prayer-reference";
import { isValidCoord } from "@/lib/qibla";
import { selectSessionWindowPrayer, type SessionPrayerRelation } from "@/lib/prayer-next";
import { PRAYER_WINDOW_BEFORE_MS } from "@/lib/prayer-window";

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
    const rsvpAt = new Date().toISOString();
    const patch: Record<string, unknown> = {
      rsvp_status: data.status,
      rsvp_eta_min: data.status === "late" ? (data.eta_min ?? null) : null,
      rsvp_at: rsvpAt,
    };

    let promotedUserId: string | null = null;
    if (data.status === "out") {
      const { data: releaseResult, error: releaseErr } = await admin.rpc(
        "release_session_participant_and_promote_waitlist",
        {
          p_session_id: data.session_id,
          p_user_id: userId,
          p_rsvp_at: rsvpAt,
          p_actor_id: userId,
          p_action: "self_rsvp_out",
        },
      );
      if (releaseErr) {
        if (releaseErr.code === "55P03")
          throw new Error("[session_busy_retry] This session is being updated — retry your RSVP.");
        if (releaseErr.code === "42501" && releaseErr.message?.includes("PARTICIPANT_MODERATED")) {
          return { ok: false, error: "MODERATED" as const };
        }
        throw new Error("[session_release_failed] Your RSVP could not be saved — retry your RSVP.");
      }
      const result = releaseResult as { updated?: boolean; promoted_user_id?: unknown } | null;
      if (!result?.updated)
        throw new Error(
          "[session_release_failed] Your seat changed — refresh and retry your RSVP.",
        );
      promotedUserId = typeof result.promoted_user_id === "string" ? result.promoted_user_id : null;
    } else {
      const { data: updated, error: updErr } = await admin
        .from("session_participants")
        .update(patch)
        .eq("session_id", data.session_id)
        .eq("user_id", userId)
        .eq("status", row.status)
        .select("id")
        .maybeSingle();
      if (updErr) {
        if (updErr.code === "55P03")
          throw new Error("[session_busy_retry] This session is being updated — retry your RSVP.");
        throw new Error("[session_release_failed] Your RSVP could not be saved — retry your RSVP.");
      }
      if (!updated)
        throw new Error(
          "[session_release_failed] Your seat changed — refresh and retry your RSVP.",
        );
    }

    try {
      const newLabel =
        data.status === "late" && data.eta_min ? `late · ~${data.eta_min}m` : data.status;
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

    if (data.status === "out" && promotedUserId) {
      const { data: sess } = await admin
        .from("sessions")
        .select("title")
        .eq("id", data.session_id)
        .maybeSingle();

      try {
        await admin.rpc("enqueue_notification", {
          _user_id: promotedUserId,
          _category: "session_reminder",
          _type: "waitlist_promoted",
          _title: `A spot opened in ${sess?.title ?? "your session"} — you're in!`,
          _body: "Tap to confirm you're coming.",
          _link: `/sessions/${data.session_id}`,
          _dedup_key: `waitlist-promote:${data.session_id}:${promotedUserId}`,
          _priority: 8,
        });
      } catch {
        /* best-effort */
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
  attended_at?: string | null;
  provenance?: "verified" | "host_attested" | "not_attended";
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
    /** QR-verified attendance (attended_at IS NOT NULL). */
    verified_attended: number;
    /** Host manually marked attendance (attended_at IS NULL). */
    host_attested: number;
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
  .handler(async ({ data, context }): Promise<RsvpSummary> => {
    const viewerId = (context as { userId: string }).userId;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: sess } = await admin
      .from("sessions")
      .select("capacity, min_confirmed, host_id")
      .eq("id", data.session_id)
      .maybeSingle();

    // Who may read who RSVP'd what.
    //
    // This function reads session_participants and profiles through the
    // service-role client, so RLS is not the gate here. Before this check any
    // signed-in user could pass any session id and receive every participant's
    // RSVP choice, ETA, reconfirmation and arrival time - for a private session
    // they were never invited to. The two callers are the host's attendance
    // overview and the participant's own RSVP card, so the rule is: the host,
    // someone actually joined to the session, or a platform admin.
    const { data: viewerRow, error: viewerErr } = await admin
      .from("session_participants")
      .select("status")
      .eq("session_id", data.session_id)
      .eq("user_id", viewerId)
      .maybeSingle();
    if (viewerErr) throw new Error("rsvp_viewer_check_failed");
    const isHost = sess?.host_id === viewerId;
    const isParticipant =
      viewerRow?.status === "joined" || viewerRow?.status === "attended";
    if (!isHost && !isParticipant) {
      const { data: isAdmin } = await admin.rpc("has_role", {
        _user_id: viewerId,
        _role: "admin",
      });
      if (!isAdmin) throw new Error("rsvp_forbidden");
    }

    const { data: parts } = await admin
      .from("session_participants")
      .select(
        "user_id, status, moderation_status, rsvp_status, rsvp_eta_min, reconfirmed_at, attended_at",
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
      const provenance =
        p.status === "attended" ? (p.attended_at ? "verified" : "host_attested") : "not_attended";
      const face: RsvpFace = {
        user_id: p.user_id,
        display_name: prof.display_name ?? null,
        avatar_url: prof.avatar_url ?? null,
        tier: prof.display_tier ?? null,
        rsvp_eta_min: p.rsvp_eta_min ?? null,
        reconfirmed_at: p.reconfirmed_at ?? null,
        attended_at: p.attended_at ?? null,
        provenance,
      };
      const key = (p.rsvp_status ?? "pending") as "in" | "late" | "out" | "pending";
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
    const verifiedAttendedCount = joined.filter(
      (p: any) => p.status === "attended" && !!p.attended_at,
    ).length;
    const hostAttestedCount = joined.filter(
      (p: any) => p.status === "attended" && !p.attended_at,
    ).length;

    return {
      counts: {
        in: buckets.in.length,
        late: buckets.late.length,
        out: buckets.out.length,
        pending: buckets.pending.length,
        en_route: buckets.en_route.length,
        confirmed_not_reconfirmed: buckets.confirmed_not_reconfirmed.length,
        verified_attended: verifiedAttendedCount,
        host_attested: hostAttestedCount,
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
  time: string | null; // HH:mm — wall-clock in venue tz
  before_kickoff: boolean;
  /** Display-only session timeline prayer; RSVP/reminders still use `prayer` above. */
  display_prayer?: {
    name: PrayerName;
    label: string;
    time: string;
    relation: SessionPrayerRelation;
    minutes_gap: number;
  } | null;
  venue_name: string | null;
  reason?: "no_venue" | "no_coords" | "unavailable" | "no_tz" | "no_window" | "no_times" | null;
  /** True only after the caller's current session visibility was verified. */
  access_verified?: boolean;
  /** Provider authority and approximate coordinate-to-zone mapping are separate facts. */
  authority?:
    | { kind: "official"; label: string; sublabel: string }
    | { kind: "calculated"; method: PrayerMethod };
  estimated?: boolean;
  zone_assignment?: {
    method: "nearest-centroid";
    zone: JakimZone;
    state: string | null;
    state_guarded: boolean;
  };
  fetched_at?: number;
  /** Minutes between the prayer time and kickoff (positive = prayer first). */
  minutes_before_kickoff?: number | null;
  /** Which reminder window this context will be injected into, if any. */
  matched_reminder_window?: "T-90m" | "T-60m" | "T-45m" | null;
  /** Minutes from now until kickoff (negative = already started). */
  minutes_until_kickoff?: number | null;
  /** Venue IANA timezone, when the provider returned one. */
  tz?: string | null;
}

/**
 * getVenuePrayerContext — reuses prayer-times.functions.ts (Aladhan).
 *
 * Returns the most relevant fard prayer (Maghrib/Isha preferred) whose time
 * falls within the 6h window BEFORE kickoff at the session's venue. Used
 * for prayer-aware reminder copy and the session-detail prayer banner.
 */
// In-process cache for venue prayer context. The upstream provider
// (Aladhan / JAKIM / MUIS composer) is deterministic per (lat,lng,day),
// so repeat views of the same session within a short window can reuse
// the previous computation. Separate TTLs so a transient provider
// outage clears quickly while good data stays warm.
const PRAYER_HIT_TTL_MS = 15 * 60 * 1000; // 15 minutes
const PRAYER_MISS_TTL_MS = 60 * 1000; // 60 seconds
const prayerCache = new Map<
  string,
  {
    at: number;
    ttl: number;
    fingerprint: string;
    value: VenuePrayerContext;
  }
>();

function prayerCountdown(kickoff: number, now: number) {
  const minutes = Math.round((kickoff - now) / 60_000);
  const window: VenuePrayerContext["matched_reminder_window"] =
    minutes <= 50 && minutes >= 30
      ? "T-45m"
      : minutes <= 75 && minutes > 50
        ? "T-60m"
        : minutes <= 105 && minutes > 75
          ? "T-90m"
          : null;
  return { minutes_until_kickoff: minutes, matched_reminder_window: window };
}

export const getVenuePrayerContext = createServerFn({ method: "GET" })
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }): Promise<VenuePrayerContext> => {
    const unavailable: VenuePrayerContext = {
      prayer: null,
      label: null,
      time: null,
      before_kickoff: false,
      venue_name: null,
      reason: "unavailable",
      access_verified: false,
    };

    // Signed-out visitors on a public session can read prayer times too.
    // Signed-in callers keep their JWT; a guest reads with the publishable
    // (anon) key, so RLS still limits the check to sessions that are public.
    let callerSupabase: any = null;
    try {
      const { createClient } = await import("@supabase/supabase-js");
      const { getRequest } = await import("@tanstack/react-start/server");
      const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const SUPABASE_PUBLISHABLE_KEY =
        process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return unavailable;
      const auth = getRequest()?.headers.get("authorization") ?? "";
      callerSupabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        global: auth ? { headers: { Authorization: auth } } : {},
        auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      });
    } catch {
      return unavailable;
    }

    // Check the caller's RLS-visible session before using the session-only
    // cache or a service-role read. A cached private venue is still private.
    try {
      const { data: visibleSession, error: visibilityError } = await callerSupabase
        .from("sessions")
        .select("id")
        .eq("id", data.session_id)
        .maybeSingle();
      if (visibilityError || !visibleSession) return unavailable;
    } catch {
      return unavailable;
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: sess, error: sessionReadError } = await admin
      .from("sessions")
      .select("start_at, end_at, lat, lng, venue_id, venue_name, venue_address")
      .eq("id", data.session_id)
      .maybeSingle();

    if (sessionReadError) return { ...unavailable, access_verified: true };
    if (!sess?.start_at) {
      return {
        prayer: null,
        label: null,
        time: null,
        before_kickoff: false,
        venue_name: null,
        reason: "no_venue",
        access_verified: true,
      };
    }

    let lat: number | null = (sess as any).lat ?? null;
    let lng: number | null = (sess as any).lng ?? null;
    let venueName: string | null = null;
    let venueCity: string | null = null;
    if (sess.venue_id) {
      const { data: v, error: venueReadError } = await admin
        .from("venues")
        .select("name, lat, lng, city")
        .eq("id", sess.venue_id)
        .maybeSingle();
      if (venueReadError) return { ...unavailable, access_verified: true };
      if (v) {
        venueName = v.name ?? null;
        venueCity = v.city ?? null;
        if (lat == null && typeof v.lat === "number") lat = v.lat;
        if (lng == null && typeof v.lng === "number") lng = v.lng;
      }
    }
    // Fall back to the session's own venue snapshot (venue_name, then city
    // inferred from address) so the prayer panel shows a real venue label
    // whenever the session has one — matching the rest of the detail page.
    if (!venueName) {
      const sessName = (sess as any).venue_name as string | null | undefined;
      const sessAddr = (sess as any).venue_address as string | null | undefined;
      if (sessName && sessName.trim()) venueName = sessName.trim();
      else if (venueCity) venueName = venueCity;
      else if (sessAddr && sessAddr.trim()) venueName = sessAddr.trim();
    }

    // Session and venue edits must invalidate a warm result. Read both only
    // after the caller's visibility check, then cache the expensive composer.
    const cacheKey = data.session_id;
    const now = Date.now();
    const fingerprint = JSON.stringify([
      sess.start_at,
      sess.end_at,
      sess.venue_id,
      lat,
      lng,
      venueName,
      venueCity,
    ]);
    const cached = prayerCache.get(cacheKey);
    if (cached && cached.fingerprint === fingerprint && now - cached.at < cached.ttl) {
      const kickoff = new Date(sess.start_at).getTime();
      return {
        ...cached.value,
        ...(cached.value.minutes_until_kickoff != null && Number.isFinite(kickoff)
          ? prayerCountdown(kickoff, now)
          : {}),
        access_verified: true,
      };
    }
    const remember = (v: VenuePrayerContext): VenuePrayerContext => {
      const good = (v.before_kickoff && !!v.time && !v.reason) || !!v.display_prayer;
      const verified = { ...v, access_verified: true };
      prayerCache.set(cacheKey, {
        at: now,
        ttl: good ? PRAYER_HIT_TTL_MS : PRAYER_MISS_TTL_MS,
        fingerprint,
        value: verified,
      });
      return verified;
    };
    if (!isValidCoord(lat, lng) || typeof lng !== "number") {
      return remember({
        prayer: null,
        label: null,
        time: null,
        before_kickoff: false,
        venue_name: venueName,
        reason: "no_coords",
      });
    }

    const start = new Date(sess.start_at);

    // Batch 1D+ FINAL: use the SERVER-side canonical composer directly
    // (import here to keep this out of client bundles). Never route through
    // another server-fn RPC stub — that leaves the callee out of the
    // per-request manifest and fails in production.
    type ComposerResult = Awaited<
      ReturnType<(typeof import("@/lib/prayer-canonical.server"))["composeCanonicalTimings"]>
    >;
    let resultDay: ComposerResult;
    let resultPrev: ComposerResult | null = null;
    let resultAfter: ComposerResult | null = null;
    try {
      const { composeCanonicalTimings } = await import("@/lib/prayer-canonical.server");
      resultDay = await composeCanonicalTimings({ lat, lng, at: start });
      // Fetch the previous venue-local day too so early-morning kickoffs
      // (e.g. 1:15 AM) can match the PREVIOUS day's Isha, not the SAME
      // day's Asr/Isha that fall AFTER kickoff.
      try {
        resultPrev = await composeCanonicalTimings({
          lat,
          lng,
          at: new Date(start.getTime() - 24 * 60 * 60_000),
        });
      } catch {
        resultPrev = null;
      }
      // Overnight sessions may include the next venue-local day's Fajr.
      // Only fetch that calendar day when the real session end crosses it.
      if (sess.end_at) {
        const endAt = new Date(sess.end_at);
        if (Number.isFinite(endAt.getTime()) && endAt > start) {
          const timezone = resultDay.timezone || "UTC";
          const ymd = (when: Date) =>
            new Intl.DateTimeFormat("en-CA", {
              timeZone: timezone,
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).format(when);
          if (ymd(endAt) !== ymd(start)) {
            try {
              resultAfter = await composeCanonicalTimings({ lat, lng, at: endAt });
            } catch {
              resultAfter = null;
            }
          }
        }
      }
    } catch {
      return remember({
        prayer: null,
        label: null,
        time: null,
        before_kickoff: false,
        venue_name: venueName,
        reason: "unavailable",
      });
    }

    // Convert a venue-local (YYYY-MM-DD, HH:mm) into an absolute UTC ms
    // using the venue's IANA timezone. Falls back to interpreting the
    // wall-clock in UTC when no tz was returned (calculated fallback).
    const zonedToUtcMs = (dateYmd: string, hhmm: string, tz: string | null): number | null => {
      const dm = dateYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const tm = hhmm.match(/^(\d{1,2}):(\d{2})/);
      if (!dm || !tm) return null;
      const y = +dm[1],
        mo = +dm[2],
        d = +dm[3];
      const hh = +tm[1],
        mm = +tm[2];
      const utcGuess = Date.UTC(y, mo - 1, d, hh, mm, 0);
      if (!tz) return utcGuess;
      try {
        const parts = new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          hour12: false,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }).formatToParts(new Date(utcGuess));
        const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
        const asIfLocal = Date.UTC(
          get("year"),
          get("month") - 1,
          get("day"),
          get("hour") === 24 ? 0 : get("hour"),
          get("minute"),
          get("second"),
        );
        const offset = asIfLocal - utcGuess;
        return utcGuess - offset;
      } catch {
        return utcGuess;
      }
    };

    const kickoff = start.getTime();
    const sixHoursMs = PRAYER_WINDOW_BEFORE_MS;
    const LABELS_R: Record<PrayerName, string> = {
      fajr: "Fajr",
      dhuhr: "Dhuhr",
      asr: "Asr",
      maghrib: "Maghrib",
      isha: "Isha",
    };
    type Cand = {
      key: PrayerName;
      label: string;
      time: string;
      dt: number;
      source: ComposerResult;
    };
    const candidates: Cand[] = [];
    const pushDay = (r: ComposerResult) => {
      const rows: Array<{ key: PrayerName; time: string }> = [
        { key: "fajr", time: r.timings.Fajr },
        { key: "dhuhr", time: r.timings.Dhuhr },
        { key: "asr", time: r.timings.Asr },
        { key: "maghrib", time: r.timings.Maghrib },
        { key: "isha", time: r.timings.Isha },
      ];
      for (const p of rows) {
        if (!p.time) continue;
        const dt = zonedToUtcMs(r.date, p.time, r.timezone);
        if (dt == null) continue;
        candidates.push({ key: p.key, label: LABELS_R[p.key], time: p.time, dt, source: r });
      }
    };
    if (resultPrev) pushDay(resultPrev);
    pushDay(resultDay);
    if (resultAfter) pushDay(resultAfter);

    // Prefer Maghrib/Isha inside the 6h window; otherwise the fard closest
    // BEFORE kickoff within 6h.
    const inWindow = candidates.filter((c) => c.dt <= kickoff && kickoff - c.dt <= sixHoursMs);
    const preferred =
      inWindow
        .filter((c) => c.key === "maghrib" || c.key === "isha")
        .sort((a, b) => b.dt - a.dt)[0] ??
      inWindow.sort((a, b) => b.dt - a.dt)[0] ??
      null;

    // Display selection is distinct from pre-kickoff reminder selection.
    // A verified prayer DURING the game is more actionable than an older
    // one before kickoff; otherwise show the closest before or shortly after.
    const rawEnd = sess.end_at ? new Date(sess.end_at).getTime() : kickoff;
    const end = Number.isFinite(rawEnd) && rawEnd > kickoff ? rawEnd : kickoff;
    const display = selectSessionWindowPrayer(candidates, kickoff, end);
    const displayPrayer: VenuePrayerContext["display_prayer"] = display
      ? {
          name: display.candidate.key,
          label: display.candidate.label,
          time: display.candidate.time,
          relation: display.relation,
          minutes_gap: display.minutesGap,
        }
      : null;

    const { minutes_until_kickoff: minsUntilKickoff, matched_reminder_window: matchedWindow } =
      prayerCountdown(kickoff, Date.now());

    const source = display?.candidate.source ?? preferred?.source ?? resultDay;
    const zone = source.zoneAssignment;
    const provenance = {
      authority: source.authority,
      estimated: source.estimated ?? false,
      fetched_at: source.fetchedAt,
      ...(zone
        ? {
            zone_assignment: {
              method: zone.method,
              zone: zone.zone,
              state: zone.state,
              state_guarded: zone.stateGuarded,
            },
          }
        : {}),
    };
    if (!preferred) {
      // A missing timezone means the wall-clock was interpreted in UTC, so the
      // prayer window was matched against the wrong times. That is a state we
      // could not check, never an empty result we can report as a finding.
      const noTz = !(source.timezone ?? null);
      return remember({
        prayer: null,
        label: null,
        time: null,
        before_kickoff: false,
        // Three different worlds used to leave through this one exit. A lookup that answered but
        // carried no usable time for any of the three days is a state we could not check, and
        // PlayerPrayerCard would have narrated it as "no fard prayer falls near kickoff" - a finding
        // we did not earn. It gets its own reason, which falls through to the cannot-check sentence.
        // "no_window" now means only what it says: we read the times and none fell within six hours.
        reason: noTz ? "no_tz" : candidates.length === 0 ? "no_times" : "no_window",
        display_prayer: displayPrayer,
        venue_name: venueName,
        minutes_before_kickoff: null,
        matched_reminder_window: matchedWindow,
        minutes_until_kickoff: minsUntilKickoff,
        tz: source.timezone ?? null,
        ...provenance,
      });
    }
    return remember({
      prayer: preferred.key,
      label: preferred.label,
      time: preferred.time,
      before_kickoff: true,
      display_prayer: displayPrayer,
      venue_name: venueName,
      minutes_before_kickoff: Math.round((kickoff - preferred.dt) / 60_000),
      matched_reminder_window: matchedWindow,
      minutes_until_kickoff: minsUntilKickoff,
      tz: source.timezone ?? null,
      ...provenance,
    });
  });
