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
type EnqueueFn = typeof import("@/lib/notify.server")["enqueueNotification"];
let _enqueue: EnqueueFn | null = null;
async function enqueueNotification(...args: Parameters<EnqueueFn>): ReturnType<EnqueueFn> {
  if (!_enqueue) _enqueue = (await import("@/lib/notify.server")).enqueueNotification;
  return _enqueue(...args);
}
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import {
  reminderCopy,
  toneForSport,
  type ReminderWindow,
} from "@/lib/reminder-copy";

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

// Reminder windows in minutes before start.
const WINDOWS: { key: ReminderWindow; offsetMin: number; priority: number }[] = [
  { key: "24h", offsetMin: 24 * 60, priority: 5 },
  { key: "3h", offsetMin: 3 * 60, priority: 6 },
  { key: "45m", offsetMin: 45, priority: 7 },
  { key: "live", offsetMin: 0, priority: 8 },
];

const TOLERANCE_MIN = 5; // ±5 min around each window
const SUPPRESS_IF_OPENED_HOURS = 6;

async function handler() {
  const now = Date.now();

  // Build the union of windows we should look at this tick. For each
  // window, the target session.start_at falls in [now + offset - tol, now + offset + tol].
  // We collect the global min/max bounds once, then filter per-window in JS
  // to keep the query simple.
  const earliest = new Date(
    now + (Math.min(...WINDOWS.map((w) => w.offsetMin)) - TOLERANCE_MIN) * 60_000,
  ).toISOString();
  const latest = new Date(
    now + (Math.max(...WINDOWS.map((w) => w.offsetMin)) + TOLERANCE_MIN) * 60_000,
  ).toISOString();

  const { data: sessions, error } = await supabaseAdmin
    .from("sessions")
    .select("id, title, start_at, host_id, sport_id")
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
  const perSession: Array<{ id: string; window: ReminderWindow; sent: number; skipped: number }> = [];

  for (const s of sessions) {
    const startMs = new Date(s.start_at).getTime();
    const minsUntil = (startMs - now) / 60_000;

    // Match the closest window within tolerance.
    const match = WINDOWS.find(
      (w) => Math.abs(minsUntil - w.offsetMin) <= TOLERANCE_MIN,
    );
    if (!match) continue;

    const tone = toneForSport(sportSlug.get(s.sport_id ?? ""));
    const { title, body } = reminderCopy(tone, match.key, s.title);

    // Resolve recipients: host + active joined participants.
    const { data: parts } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status")
      .eq("session_id", s.id);

    const recipients = new Set<string>();
    if (s.host_id) recipients.add(s.host_id);
    for (const p of parts ?? []) {
      if (p.moderation_status && p.moderation_status !== "active") continue;
      if (p.status !== "joined" && p.status !== "attended") continue;
      if (p.user_id) recipients.add(p.user_id);
    }
    if (recipients.size === 0) continue;

    // Smart suppression: for the late windows, drop recipients who already
    // opened a notification for this session recently.
    let suppressIds = new Set<string>();
    if (match.key === "45m" || match.key === "live") {
      const since = new Date(now - SUPPRESS_IF_OPENED_HOURS * 60 * 60_000).toISOString();
      const { data: opened } = await supabaseAdmin
        .from("notification_deliveries")
        .select("user_id")
        .in("user_id", Array.from(recipients))
        .gte("opened_at", since)
        .like("metadata->>session_id", s.id);
      for (const r of opened ?? []) {
        if (r.user_id) suppressIds.add(r.user_id);
      }
    }

    const dedup = `reminder:${s.id}:${match.key}`;
    const link = `/sessions/${s.id}`;
    let sent = 0;
    let skipped = 0;
    for (const uid of recipients) {
      if (suppressIds.has(uid)) {
        skipped += 1;
        continue;
      }
      const res = await enqueueNotification({
        userId: uid,
        category: "session_reminder",
        type: `reminder_${match.key}`,
        title,
        body,
        link,
        dedupKey: dedup,
        priority: match.priority,
        metadata: {
          session_id: s.id,
          window: match.key,
          tone,
          // Link back to the transactional email (if this window has one)
          email_idempotency_key: EMAIL_TEMPLATE_BY_WINDOW[match.key]
            ? `reminder-email:${s.id}:${match.key}:${uid}`
            : undefined,
          email_template: EMAIL_TEMPLATE_BY_WINDOW[match.key],
        },
      });
      if (res.sent) sent += 1;
      else skipped += 1;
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
        recipientIds: Array.from(recipients).filter((id) => !suppressIds.has(id)),
        isTest: false,
      });
    }

    totalSent += sent;
    totalSkipped += skipped;
    perSession.push({ id: s.id, window: match.key, sent, skipped });
  }

  return Response.json({
    ok: true,
    sessions: sessions.length,
    sent: totalSent,
    skipped: totalSkipped,
    details: perSession,
  });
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
      const res = await sendTransactionalEmailServer({
        templateName: args.templateName,
        recipientEmail: email,
        templateData: {
          sessionTitle: args.sessionTitle,
          whenLine,
          startTime,
          sessionUrl: `https://ilwirsports.app${args.link}`,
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
