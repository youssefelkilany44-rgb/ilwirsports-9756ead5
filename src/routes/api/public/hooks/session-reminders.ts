/**
 * Smart session reminders cron hook.
 *
 * Scheduled by pg_cron every 5 minutes. For each scheduled session whose
 * `start_at` lands in one of the four reminder windows
 * (24h / 3h / 45m / live = 0), fan a single push out to the host + every
 * active joined participant via the central `enqueueNotification` service.
 *
 * The central service handles:
 *   - per-user pref + Minimal Mode gating
 *   - daily/cooldown caps
 *   - dedupe via `dedupKey = reminder:{sessionId}:{window}` (one push per
 *     recipient per window, forever)
 *   - engagement-decay suppression
 *
 * Smart suppression: a recipient that already OPENED any notification for
 * this same session in the past 6 hours is skipped for the 45m / live
 * windows (they're already engaged; the push would be noise).
 *
 * Windows are matched with a ±5min tolerance so a 5-minute cron interval
 * catches every session exactly once.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
type EnqueueFn = (typeof import("@/lib/notify.server"))["enqueueNotification"];
let _enqueue: EnqueueFn | null = null;
async function enqueueNotification(...args: Parameters<EnqueueFn>): ReturnType<EnqueueFn> {
  if (!_enqueue) _enqueue = (await import("@/lib/notify.server")).enqueueNotification;
  return _enqueue(...args);
}
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import {
  reminderCopy,
  toneForSport,
  pickPunctualityLine,
  prayerReminderLine,
  promotedWaitlistCopy,
  type ReminderWindow,
} from "@/lib/reminder-copy";
import { promotedPendingIds } from "@/lib/session-reminder-targets";
import { getVenuePrayerContext } from "@/lib/rsvp.functions";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

// Windows that also trigger a transactional email (premium operational cadence).
const EMAIL_TEMPLATE_BY_WINDOW: Partial<Record<ReminderWindow, string>> = {
  "24h": "session-prep",
  "3h": "session-arrival",
};

export const Route = createFileRoute("/api/public/hooks/session-reminders")({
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

// Reminder windows in minutes before start. Order matters for matching
// (find returns the first hit; non-overlapping ±5min bands keep this safe).
const WINDOWS: { key: ReminderWindow; offsetMin: number; priority: number }[] = [
  { key: "24h", offsetMin: 24 * 60, priority: 5 },
  { key: "3h", offsetMin: 3 * 60, priority: 6 },
  { key: "90m", offsetMin: 90, priority: 7 },
  { key: "60m", offsetMin: 60, priority: 8 },
  { key: "45m", offsetMin: 45, priority: 7 },
  { key: "live", offsetMin: 0, priority: 8 },
];

const TOLERANCE_MIN = 5; // ±5 min around each window
const SUPPRESS_IF_OPENED_HOURS = 6;

/**
 * Implementation-intention overrides for the RSVP-aware windows.
 * Beats generic "reminder" copy when behaviour change is the goal.
 */
function rsvpAskCopy(
  windowKey: ReminderWindow,
  sessionTitle: string,
): { title: string; body: string } | null {
  const t = sessionTitle.trim();
  if (windowKey === "24h") {
    return {
      title: `You're on for ${t} — you in?`,
      body: "One tap: I'm In · Running late · Can't make it. Confirmed players stop getting pinged.",
    };
  }
  if (windowKey === "45m") {
    return {
      title: `Last call · ${t}`,
      body: "No reply means we'll offer your spot to the waitlist. Tap to confirm.",
    };
  }
  return null; // 90m uses reminder-copy override; 3h/live fall through
}

async function handler() {
  const now = Date.now();

  const earliest = new Date(
    now + (Math.min(...WINDOWS.map((w) => w.offsetMin)) - TOLERANCE_MIN) * 60_000,
  ).toISOString();
  const latest = new Date(
    now + (Math.max(...WINDOWS.map((w) => w.offsetMin)) + TOLERANCE_MIN) * 60_000,
  ).toISOString();

  const { data: sessions, error } = await supabaseAdmin
    .from("sessions")
    .select(
      "id, title, start_at, host_id, sport_id, capacity, min_confirmed, auto_release_unconfirmed",
    )
    .eq("status", "scheduled")
    .gte("start_at", earliest)
    .lte("start_at", latest)
    .limit(500);

  if (error) {
    console.error("[session-reminders] select failed", error);
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!sessions || sessions.length === 0) {
    return Response.json({ ok: true, sessions: 0, sent: 0 });
  }

  // Preload sport slugs in one query.
  const sportIds = Array.from(
    new Set(sessions.map((s) => s.sport_id).filter((x): x is string => !!x)),
  );
  const sportSlug = new Map<string, string>();
  if (sportIds.length > 0) {
    const { data: sports } = await supabaseAdmin
      .from("sports")
      .select("id, slug")
      .in("id", sportIds);
    for (const s of sports ?? []) sportSlug.set(s.id, s.slug);
  }

  let totalSent = 0;
  let totalSkipped = 0;
  const perSession: Array<{ id: string; window: ReminderWindow; sent: number; skipped: number }> =
    [];

  for (const s of sessions) {
    const sAny = s as any;
    const startMs = new Date(s.start_at).getTime();
    const minsUntil = (startMs - now) / 60_000;

    const match = WINDOWS.find((w) => Math.abs(minsUntil - w.offsetMin) <= TOLERANCE_MIN);
    if (!match) continue;

    const tone = toneForSport(sportSlug.get(s.sport_id ?? ""));
    const base = reminderCopy(tone, match.key, s.title);
    const override = rsvpAskCopy(match.key, s.title);
    const title = override?.title ?? base.title;
    let body = override?.body ?? base.body;

    // Resolve roster + RSVP buckets. Host is NOT in the loop.
    const { data: parts, error: partsErr } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status, rsvp_status, reconfirmed_at, promoted_at")
      .eq("session_id", s.id);
    if (partsErr) {
      // Never let a schema mismatch silently look like an empty roster.
      console.error("[session-reminders] roster read failed", s.id, partsErr.message);
      continue;
    }

    const joined: {
      user_id: string;
      rsvp_status: string;
      reconfirmed_at: string | null;
      promoted_at: string | null;
    }[] = [];
    for (const p of parts ?? []) {
      if (!p.user_id) continue;
      if (p.moderation_status && p.moderation_status !== "active") continue;
      if (p.status !== "joined" && p.status !== "attended") continue;
      joined.push({
        user_id: p.user_id,
        rsvp_status: ((p as any).rsvp_status as string) ?? "pending",
        reconfirmed_at: ((p as any).reconfirmed_at as string | null) ?? null,
        promoted_at: p.promoted_at ?? null,
      });
    }
    if (joined.length === 0) continue;

    const isConfirmed = (r: string) => r === "in" || r === "late";
    const confirmedIds = joined.filter((p) => isConfirmed(p.rsvp_status)).map((p) => p.user_id);
    const pendingIds = joined.filter((p) => p.rsvp_status === "pending").map((p) => p.user_id);
    const enRouteIds = joined
      .filter((p) => isConfirmed(p.rsvp_status) && !!p.reconfirmed_at)
      .map((p) => p.user_id);
    const confirmedNotReconfirmedIds = joined
      .filter((p) => isConfirmed(p.rsvp_status) && !p.reconfirmed_at)
      .map((p) => p.user_id);
    // T296: a waitlisted player promoted after the T-24h ask never answered it,
    // so the confirmed-only T-60 touch would skip them. Ask that cohort once,
    // with an ETA option, instead of waiting for the T-45 "last call".
    const promotedPending = promotedPendingIds(
      joined.map((p) => ({
        userId: p.user_id,
        rsvpStatus: p.rsvp_status,
        promotedAt: p.promoted_at,
      })),
    );

    // Prayer-aware copy injection at 90m/60m windows (one shared venue time).
    if (match.key === "90m" || match.key === "60m") {
      try {
        const pctx = await (getVenuePrayerContext as any)({
          data: { session_id: s.id },
        });
        if (pctx?.before_kickoff && pctx?.label && pctx?.time) {
          body = `${body}\n\n${prayerReminderLine(pctx.label, pctx.time, pctx.venue_name ?? null)}`;
        }
      } catch {
        /* prayer enrichment is best-effort */
      }
    }

    // Deen/Ikhlās/Respect tag on 90m/60m/45m — rotate by session id hash.
    if (match.key === "90m" || match.key === "60m" || match.key === "45m") {
      const seed = Array.from(s.id).reduce((a, c) => a + c.charCodeAt(0), 0);
      body = `${body}\n\n${pickPunctualityLine(seed)}`;
    }

    // Window targeting:
    //   - 24h            → everyone (the RSVP ask).
    //   - 60m re-confirm → ONLY confirmed players who haven't tapped
    //     "on my way" yet (the flake-killer; 2nd & final touch).
    //   - other windows  → pending only.
    let targetIds: string[];
    if (match.key === "24h") {
      targetIds = joined.map((p) => p.user_id);
    } else if (match.key === "60m") {
      targetIds = [...confirmedNotReconfirmedIds, ...promotedPending];
    } else {
      targetIds = pendingIds;
    }

    // Smart suppression on late windows: if they already opened a recent
    // notification for this session, skip — they're engaged.
    const suppressIds = new Set<string>();
    if ((match.key === "45m" || match.key === "live") && targetIds.length > 0) {
      const since = new Date(now - SUPPRESS_IF_OPENED_HOURS * 60 * 60_000).toISOString();
      const { data: opened } = await supabaseAdmin
        .from("notification_deliveries")
        .select("user_id")
        .in("user_id", targetIds)
        .gte("opened_at", since)
        .like("metadata->>session_id", s.id);
      for (const r of opened ?? []) {
        if (r.user_id) suppressIds.add(r.user_id);
      }
    }

    const dedup = `reminder:${s.id}:${match.key}`;
    // T-60m reminders only target confirmed-not-reconfirmed players, so the
    // deep link routes them straight to the "on my way" one-tap action.
    const link = match.key === "60m" ? `/sessions/${s.id}?rsvp=enroute` : `/sessions/${s.id}`;
    // The promoted cohort has not answered yet, so "on my way" would dead-end
    // (RsvpCard asks them to confirm first). Send them to the one-tap confirm.
    const promotedSet = new Set(promotedPending);
    const promotedCopy = promotedPending.length ? promotedWaitlistCopy(tone, s.title) : null;
    let sent = 0;
    let skipped = 0;
    for (const uid of targetIds) {
      if (suppressIds.has(uid)) {
        skipped += 1;
        continue;
      }
      const promotedAsk = promotedSet.has(uid) && promotedCopy !== null;
      const res = await enqueueNotification({
        userId: uid,
        category: "session_reminder",
        type: promotedAsk ? "reminder_60m_promoted" : `reminder_${match.key}`,
        title: promotedAsk ? promotedCopy.title : title,
        body: promotedAsk ? promotedCopy.body : body,
        link: promotedAsk ? `/sessions/${s.id}?rsvp=in` : link,
        dedupKey: dedup,
        priority: match.priority,
        metadata: {
          session_id: s.id,
          window: match.key,
          tone,
          rsvp_ask: match.key === "24h",
          reconfirm_ask: match.key === "60m",
          promoted_prompt: promotedAsk,
          email_idempotency_key: EMAIL_TEMPLATE_BY_WINDOW[match.key]
            ? `reminder-email:${s.id}:${match.key}:${uid}`
            : undefined,
          email_template: EMAIL_TEMPLATE_BY_WINDOW[match.key],
        },
      });
      if (res.sent) sent += 1;
      else skipped += 1;
    }

    // ── Host gets ONE calm summary at T-3h iff the roster's underwater.
    if (match.key === "3h" && sAny.host_id) {
      const cap = (sAny.capacity as number | null) ?? null;
      const minConfirmed =
        (sAny.min_confirmed as number | null) ?? (cap ? Math.ceil(cap / 2) : null);
      const confirmedCount = confirmedIds.length;
      if (minConfirmed && confirmedCount < minConfirmed) {
        try {
          await enqueueNotification({
            userId: sAny.host_id,
            category: "session_reminder",
            type: "host_below_minimum",
            title: `Heads up — ${confirmedCount}/${minConfirmed} confirmed for ${s.title}`,
            body: `${pendingIds.length} haven't replied yet — we're nudging them. No action needed.`,
            link,
            dedupKey: `host-below-min:${s.id}`,
            priority: 7,
            metadata: {
              session_id: s.id,
              confirmed: confirmedCount,
              needed: minConfirmed,
              pending: pendingIds.length,
            },
          });
        } catch (err) {
          console.error("[session-reminders] host summary failed", err);
        }
      }
    }

    // ── Host readiness summary at T-60m (positive + at-risk).
    // The second (and final) host touch in addition to the T-3h below-min ping.
    if (match.key === "60m" && sAny.host_id) {
      const cap = (sAny.capacity as number | null) ?? null;
      const minConfirmed =
        (sAny.min_confirmed as number | null) ?? (cap ? Math.ceil(cap / 2) : null);
      const onTheWay = enRouteIds.length;
      const goneQuiet = confirmedNotReconfirmedIds.length;
      const silent = pendingIds.length;
      const readyCount = confirmedIds.length; // confirmed (any reconfirm state)
      const atRisk = minConfirmed != null && readyCount + 0 < minConfirmed;
      const statusTag = atRisk ? "at risk — under your minimum" : "roster solid";
      try {
        await enqueueNotification({
          userId: sAny.host_id,
          category: "session_reminder",
          type: "host_readiness_60m",
          title: `${s.title} — 1 hour to go`,
          body: `✅ ${onTheWay} on their way · 🕒 ${goneQuiet} said yes, gone quiet · ❌ ${silent} silent · ${statusTag}.`,
          link,
          dedupKey: `host-readiness-60m:${s.id}`,
          priority: atRisk ? 8 : 6,
          metadata: {
            session_id: s.id,
            en_route: onTheWay,
            confirmed_not_reconfirmed: goneQuiet,
            pending: silent,
            min_confirmed: minConfirmed,
            at_risk: atRisk,
          },
        });
      } catch (err) {
        console.error("[session-reminders] host readiness failed", err);
      }
    }

    // ── At-risk spot release (T-45m / T-30m grace) — only when the host
    // opted in AND a waitlist exists. Confirmed-but-not-reconfirmed players
    // lose their spot to the next waitlister so the roster fills.
    if (
      match.key === "45m" &&
      sAny.auto_release_unconfirmed === true &&
      confirmedNotReconfirmedIds.length > 0
    ) {
      const { data: waitlistRow } = await supabaseAdmin
        .from("session_participants")
        .select("user_id, joined_at")
        .eq("session_id", s.id)
        .eq("status", "waitlist")
        .order("joined_at", { ascending: true, nullsFirst: false })
        .limit(confirmedNotReconfirmedIds.length);
      const waiters = (waitlistRow ?? []) as Array<{ user_id: string; joined_at: string | null }>;
      let wIdx = 0;
      for (const uid of confirmedNotReconfirmedIds) {
        if (wIdx >= waiters.length) break;
        await supabaseAdmin
          .from("session_participants")
          .update({
            rsvp_status: "out",
            rsvp_at: new Date().toISOString(),
            status: "left",
          } as any)
          .eq("session_id", s.id)
          .eq("user_id", uid);
        const promo = waiters[wIdx++];
        const { error: promErr } = await supabaseAdmin
          .from("session_participants")
          .update({ status: "joined", promoted_at: new Date().toISOString() } as any)
          .eq("session_id", s.id)
          .eq("user_id", promo.user_id)
          .eq("status", "waitlist");
        if (!promErr) {
          try {
            await enqueueNotification({
              userId: promo.user_id,
              category: "session_reminder",
              type: "waitlist_promoted",
              title: `A spot opened in ${s.title} — you're in!`,
              body: "Tap to confirm you're coming.",
              link,
              dedupKey: `waitlist-promote:${s.id}:${promo.user_id}`,
              priority: 8,
            });
          } catch {
            /* best-effort */
          }
        }
      }
    }

    // ── Optional auto spot-release: at the live tick, after the loss-framed
    // 45m nudge has had its grace, free still-pending seats so the waitlist
    // can fill. Default-on only when there's a waitlist AND the host opted in.
    if (match.key === "live" && sAny.auto_release_unconfirmed === true && pendingIds.length > 0) {
      const { data: waitlistRow } = await supabaseAdmin
        .from("session_participants")
        .select("user_id, joined_at")
        .eq("session_id", s.id)
        .eq("status", "waitlist")
        .order("joined_at", { ascending: true, nullsFirst: false })
        .limit(pendingIds.length);
      const waiters = (waitlistRow ?? []) as Array<{ user_id: string; joined_at: string | null }>;
      let wIdx = 0;
      for (const uid of pendingIds) {
        if (wIdx >= waiters.length) break;
        // Mark the pending player as out (RSVP) + release the seat.
        await supabaseAdmin
          .from("session_participants")
          .update({ rsvp_status: "out", rsvp_at: new Date().toISOString(), status: "left" } as any)
          .eq("session_id", s.id)
          .eq("user_id", uid);
        const promo = waiters[wIdx++];
        const { error: promErr } = await supabaseAdmin
          .from("session_participants")
          .update({ status: "joined", promoted_at: new Date().toISOString() } as any)
          .eq("session_id", s.id)
          .eq("user_id", promo.user_id)
          .eq("status", "waitlist");
        if (!promErr) {
          try {
            await enqueueNotification({
              userId: promo.user_id,
              category: "session_reminder",
              type: "waitlist_promoted",
              title: `A spot opened in ${s.title} — you're in!`,
              body: "Tap to confirm you're coming.",
              link,
              dedupKey: `waitlist-promote:${s.id}:${promo.user_id}`,
              priority: 8,
            });
          } catch {
            /* best-effort */
          }
        }
      }
    }

    // Premium email cadence — only at 24h (prep) and 3h (arrival) windows.
    const emailTemplate = EMAIL_TEMPLATE_BY_WINDOW[match.key];
    if (emailTemplate) {
      await runEmailReminders({
        sessionId: s.id,
        sessionTitle: s.title,
        startAt: s.start_at,
        link,
        windowKey: match.key,
        templateName: emailTemplate,
        recipientIds: targetIds.filter((id) => !suppressIds.has(id)),
        isTest: false,
      });
    }

    totalSent += sent;
    totalSkipped += skipped;
    perSession.push({ id: s.id, window: match.key, sent, skipped });
  }

  // ── T-30m AI Confirm Calls pass (final escalation rung).
  // For sessions with ai_calls_enabled = true whose start is ~30 min out,
  // fire one Bland call per still-unconfirmed player who has phone +
  // allow_ai_calls. Cost caps + perk gate enforced inside runPlaceConfirmCall.
  const aiCallsFired = await runAiConfirmCallsPass(sessions, now);

  return Response.json({
    ok: true,
    sessions: sessions.length,
    sent: totalSent,
    skipped: totalSkipped,
    ai_calls_fired: aiCallsFired,
    details: perSession,
  });
}

const AI_CALL_OFFSET_MIN = 30;
const AI_CALL_TOLERANCE_MIN = 5;

async function runAiConfirmCallsPass(
  sessions: Array<{ id: string; start_at: string; host_id: string | null }>,
  now: number,
): Promise<number> {
  let fired = 0;
  const candidates = sessions.filter((s) => {
    const mins = (new Date(s.start_at).getTime() - now) / 60_000;
    return Math.abs(mins - AI_CALL_OFFSET_MIN) <= AI_CALL_TOLERANCE_MIN;
  });
  if (!candidates.length) return 0;

  // Global kill switch — feature_flags.ai_calls must be enabled.
  const { data: flagRow } = await supabaseAdmin
    .from("feature_flags")
    .select("enabled")
    .eq("key", "ai_calls")
    .maybeSingle();
  if (!(flagRow as any)?.enabled) return 0;

  const ids = candidates.map((s) => s.id);
  const { data: flagRows } = await supabaseAdmin
    .from("sessions")
    .select("id, host_id, ai_calls_enabled")
    .in("id", ids);
  const enabled = new Map<string, string | null>();
  for (const r of flagRows ?? []) {
    if ((r as any).ai_calls_enabled) enabled.set((r as any).id, (r as any).host_id ?? null);
  }
  if (enabled.size === 0) return 0;

  const { hasPerk } = await import("@/lib/membership-perks");
  const { runPlaceConfirmCall } = await import("@/lib/bland-calls.functions");

  for (const [sessionId, hostId] of enabled.entries()) {
    if (!hostId) continue;

    // Pro+ OR active trial on THIS session.
    const tierResult = await resolveActiveMembershipTier(supabaseAdmin as any, hostId);
    if (!tierResult.ok) continue;
    const tier = tierResult.tier;
    let allowed = hasPerk(tier, "calls.aiConfirm");
    if (!allowed) {
      const { data: prof } = await supabaseAdmin
        .from("profiles")
        .select("ai_call_trial_session_id")
        .eq("id", hostId)
        .maybeSingle();
      if ((prof as any)?.ai_call_trial_session_id === sessionId) allowed = true;
    }
    if (!allowed) continue;

    const { data: parts } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status, rsvp_status, reconfirmed_at")
      .eq("session_id", sessionId);

    const targets: string[] = [];
    for (const p of parts ?? []) {
      const pa = p as any;
      if (!pa.user_id) continue;
      if (pa.moderation_status && pa.moderation_status !== "active") continue;
      if (pa.status !== "joined" && pa.status !== "attended") continue;
      const rsvp = (pa.rsvp_status as string) ?? "pending";
      const confirmed = rsvp === "in" || rsvp === "late";
      // unconfirmed = pending OR confirmed-without-reconfirmation
      if (rsvp === "pending" || (confirmed && !pa.reconfirmed_at)) {
        targets.push(pa.user_id);
      }
    }
    if (!targets.length) continue;

    // Skip players who already had a call attempt for this session.
    const { data: already } = await supabaseAdmin
      .from("session_call_attempts")
      .select("user_id")
      .eq("session_id", sessionId)
      .in("user_id", targets);
    const alreadySet = new Set((already ?? []).map((r: any) => r.user_id));

    for (const uid of targets) {
      if (alreadySet.has(uid)) continue;
      const res = await runPlaceConfirmCall(sessionId, uid, 1);
      if (res.ok) fired += 1;
    }
  }
  return fired;
}

/**
 * Shared email-reminder runner: used by both the cron above and the
 * admin test endpoint. Logs ONE session_email_dispatches row per
 * recipient with status/reason and links back to the message_id.
 */
export interface RunEmailRemindersArgs {
  sessionId: string;
  sessionTitle: string;
  startAt: string;
  link: string;
  windowKey: ReminderWindow;
  templateName: string;
  recipientIds: string[];
  isTest: boolean;
  forceEmail?: string;
}

export async function runEmailReminders(args: RunEmailRemindersArgs) {
  if (args.recipientIds.length === 0) return { attempted: 0, sent: 0, skipped: 0, failed: 0 };
  const { data: profs } = await supabaseAdmin
    .from("profiles_private")
    .select("id, notif_minimal_mode, notif_sessions, notif_session_emails")
    .in("id", args.recipientIds);
  const prefById = new Map<string, any>((profs ?? []).map((p: any) => [p.id, p]));
  const startDate = new Date(args.startAt);
  const whenLine = startDate.toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const startTime = args.windowKey === "3h" ? "in 3 hours" : whenLine;
  const source = args.isTest ? "test" : "cron";
  const dispatchRows: any[] = [];
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const uid of args.recipientIds) {
    const pref = prefById.get(uid);
    const idempotencyKey = `${
      args.isTest ? "reminder-email-test" : "reminder-email"
    }:${args.sessionId}:${args.windowKey}:${uid}${args.isTest ? `:${Date.now()}` : ""}`;
    const base: any = {
      session_id: args.sessionId,
      host_id: null,
      template_name: args.templateName,
      window_key: args.isTest ? `test:${args.windowKey}` : args.windowKey,
      source,
      recipient_user_id: uid,
      recipient_email: null,
      idempotency_key: idempotencyKey,
      is_test: args.isTest,
    };
    if (
      !args.isTest &&
      (pref?.notif_minimal_mode ||
        pref?.notif_sessions === false ||
        pref?.notif_session_emails === false)
    ) {
      skipped += 1;
      dispatchRows.push({
        ...base,
        status: "skipped",
        reason: pref?.notif_minimal_mode
          ? "minimal_mode"
          : pref?.notif_session_emails === false
            ? "user_opt_out"
            : "sessions_disabled",
      });
      continue;
    }
    try {
      let email = args.forceEmail;
      if (!email) {
        const { data: u } = await supabaseAdmin.auth.admin.getUserById(uid);
        email = u?.user?.email ?? undefined;
      }
      if (!email) {
        skipped += 1;
        dispatchRows.push({ ...base, status: "skipped", reason: "no_email" });
        continue;
      }
      base.recipient_email = email.toLowerCase();
      // Lane C: the 24h window IS the flagged RSVP ask — attach one-tap
      // YES / RELEASE SPOT links (server-minted signed URLs). Other windows
      // keep the plain session link. Best-effort: mint failure sends the
      // plain email rather than dropping the reminder.
      let yesUrl: string | null = null;
      let releaseUrl: string | null = null;
      if (args.windowKey === "24h") {
        try {
          const { mintRsvpActionPair } = await import("@/lib/signed-action.server");
          const pair = await mintRsvpActionPair({ userId: uid, sessionId: args.sessionId, ttlSeconds: 30 * 3600 });
          yesUrl = pair.yesUrl;
          releaseUrl = pair.releaseUrl;
        } catch {
          /* plain email fallback */
        }
      }
      const res = await sendTransactionalEmailServer({
        templateName: args.templateName,
        recipientEmail: email,
        templateData: {
          // `title` is what event-notification.tsx reads for the subject line.
          // Without it the subject falls back to "An update from ILWIR".
          title: args.sessionTitle,
          sessionTitle: args.sessionTitle,
          whenLine,
          startTime,
          sessionUrl: `https://ilwirsports.app${args.link}`,
          yesUrl,
          releaseUrl,
        },
        idempotencyKey,
      });
      if (res.sent) {
        sent += 1;
        dispatchRows.push({ ...base, status: "sent", message_id: res.messageId });
      } else {
        const reason = (res as any).reason ?? "unknown";
        if (reason === "suppressed" || reason === "token_used_no_suppression") {
          skipped += 1;
          dispatchRows.push({ ...base, status: "skipped", reason });
        } else {
          failed += 1;
          dispatchRows.push({ ...base, status: "failed", reason });
        }
      }
    } catch (err: any) {
      failed += 1;
      dispatchRows.push({ ...base, status: "failed", reason: err?.message ?? "exception" });
      console.error("[session-reminders] email failed", err);
    }
  }

  if (dispatchRows.length > 0) {
    await supabaseAdmin.from("session_email_dispatches").insert(dispatchRows as any);
  }
  return { attempted: args.recipientIds.length, sent, skipped, failed };
}
