/**
 * Server runner for session review reminders (called by the cron hook).
 *
 * Per run it reads at most REVIEW_REMINDER_MAX_SESSIONS sessions, asks the pure
 * planner what is due, and delivers each reminder in this order:
 *   1. push claim: notifyUsers writes the notification_history row keyed by the
 *      dedupe key and sends the push. The unique index on (user_id, dedupe_key)
 *      is what stops a repeat, so a second run finds the row and sends nothing.
 *   2. bell row: create_notification (service role) writes the in-app
 *      notification. It runs only when step 1 recorded a new claim.
 *   3. WhatsApp (026 T053): optional and off by default. Only the first player
 *      ask is eligible, the player must have opted in with a verified phone, and
 *      the send is claimed in `whatsapp_message_log` first so it happens once.
 *      A blocked or failed send never affects steps 1, 2 or 4.
 *   4. email: sendTransactionalEmailServer, idempotent on the dedupe key. An
 *      email failure is logged and never stops the batch.
 *
 * It returns counts only. Never log an address, an id or a message body.
 * Server-only: imports the service client. Never import it from client code.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createBellNotification } from "@/lib/bell-notification.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import { notifyUsers } from "@/lib/notify.server";
import { isInQuietHours, QUIET_HOURS_TZ } from "@/lib/quiet-hours";
import { reviewReminderMessage } from "@/lib/session-review/copy";
import {
  planReviewReminders,
  REVIEW_REMINDER_KEY_PREFIX,
  type DueReminder,
  type ReviewReminderParticipant,
  type ReviewReminderPolicy,
  type ReviewReminderSession,
} from "@/lib/session-review/reminders";
import { REVIEW_WINDOW_MS } from "@/lib/session-review/window";
import {
  dispatchReviewWhatsApp,
  reviewWhatsAppAvailable,
} from "@/lib/whatsapp/review-dispatch.server";
import { whatsappDayStart, whatsappMonthStart } from "@/lib/whatsapp/policy.server";

/** Sessions read per run: soonest upcoming first, then the newest ended. */
export const REVIEW_REMINDER_MAX_SESSIONS = 25;
/** Reminders delivered per run. Anything beyond stays due for the next run. */
export const REVIEW_REMINDER_MAX_DELIVERIES = 200;

const UPCOMING_WINDOW_MS = 24 * 60 * 60 * 1000;
const ID_CHUNK = 100;
const SESSION_COLUMNS = "id,title,host_id,start_at,end_at,status,visibility";

export type ReviewReminderRunResult = {
  sessions: number;
  has_more: boolean;
  planned: number;
  delivered: number;
  skipped: number;
  emailed: number;
  email_suppressed: number;
  email_failed: number;
  bell_failed: number;
  failed: number;
  deferred: number;
  whatsapp_sent: number;
  whatsapp_skipped: number;
  whatsapp_already: number;
  whatsapp_failed: number;
};

type SessionRow = {
  id: string;
  title: string | null;
  host_id: string;
  start_at: string;
  end_at: string | null;
  status: string;
  visibility: string;
};
type ParticipantRow = {
  session_id: string;
  user_id: string;
  status: string;
  moderation_status: string | null;
};
type ReviewRow = { session_id: string; reviewer_id: string | null };
type PrefRow = {
  id: string;
  notif_minimal_mode: boolean | null;
  notif_sessions: boolean | null;
  notif_session_emails: boolean | null;
  notif_quiet_start: string | null;
  notif_quiet_end: string | null;
  reminder_timezone: string | null;
};
type HistoryRow = { dedupe_key: string | null };

function emptyResult(sessions: number, hasMore: boolean): ReviewReminderRunResult {
  return {
    sessions,
    has_more: hasMore,
    planned: 0,
    delivered: 0,
    skipped: 0,
    emailed: 0,
    email_suppressed: 0,
    email_failed: 0,
    bell_failed: 0,
    failed: 0,
    deferred: 0,
    whatsapp_sent: 0,
    whatsapp_skipped: 0,
    whatsapp_already: 0,
    whatsapp_failed: 0,
  };
}

function chunked<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Upcoming sessions (soonest first), then recently ended ones (newest first), without duplicates. */
async function loadCandidateSessions(now: Date): Promise<{ rows: SessionRow[]; hasMore: boolean }> {
  const nowIso = now.toISOString();
  const limit = REVIEW_REMINDER_MAX_SESSIONS + 1;
  const [upcoming, ended] = await Promise.all([
    supabaseAdmin
      .from("sessions")
      .select(SESSION_COLUMNS)
      .neq("status", "cancelled")
      .gte("start_at", nowIso)
      .lte("start_at", new Date(now.getTime() + UPCOMING_WINDOW_MS).toISOString())
      .order("start_at", { ascending: true })
      .limit(limit),
    supabaseAdmin
      .from("sessions")
      .select(SESSION_COLUMNS)
      .neq("status", "cancelled")
      .gte("end_at", new Date(now.getTime() - REVIEW_WINDOW_MS).toISOString())
      .lte("end_at", nowIso)
      .order("end_at", { ascending: false })
      .limit(limit),
  ]);
  if (upcoming.error || ended.error) throw new Error("session_candidates_failed");

  const seen = new Set<string>();
  const merged: SessionRow[] = [];
  for (const row of [...(upcoming.data ?? []), ...(ended.data ?? [])] as SessionRow[]) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    merged.push(row);
  }
  return {
    rows: merged.slice(0, REVIEW_REMINDER_MAX_SESSIONS),
    hasMore: merged.length > REVIEW_REMINDER_MAX_SESSIONS,
  };
}

async function loadParticipants(sessionIds: string[]): Promise<ParticipantRow[]> {
  const { data, error } = await supabaseAdmin
    .from("session_participants")
    .select("session_id,user_id,status,moderation_status")
    .in("session_id", sessionIds);
  if (error) throw new Error("participants_failed");
  return (data ?? []) as ParticipantRow[];
}

async function loadReviews(sessionIds: string[]): Promise<ReviewRow[]> {
  // The generated Database type predates the review columns; this read is isolated
  // the same way the nudge path isolates it (session-reviews.nudges.server.ts).
  const { data, error } = await (supabaseAdmin as any)
    .from("session_reviews")
    .select("session_id,reviewer_id")
    .in("session_id", sessionIds);
  if (error) throw new Error("reviews_failed");
  return (data ?? []) as ReviewRow[];
}

async function loadPrefs(userIds: string[]): Promise<PrefRow[]> {
  const rows: PrefRow[] = [];
  for (const ids of chunked(userIds, ID_CHUNK)) {
    const { data, error } = await supabaseAdmin
      .from("profiles_private")
      .select(
        "id,notif_minimal_mode,notif_sessions,notif_session_emails,notif_quiet_start,notif_quiet_end,reminder_timezone",
      )
      .in("id", ids);
    if (error) throw new Error("prefs_failed");
    rows.push(...((data ?? []) as PrefRow[]));
  }
  return rows;
}

async function loadSentKeys(userIds: string[]): Promise<Set<string>> {
  const keys = new Set<string>();
  for (const ids of chunked(userIds, ID_CHUNK)) {
    const { data, error } = await supabaseAdmin
      .from("notification_history")
      .select("dedupe_key")
      .in("user_id", ids)
      .like("dedupe_key", `${REVIEW_REMINDER_KEY_PREFIX}%`);
    if (error) throw new Error("history_failed");
    for (const row of (data ?? []) as HistoryRow[]) {
      if (row.dedupe_key) keys.add(row.dedupe_key);
    }
  }
  return keys;
}

/** Session updates on gates push and email. Email also needs session email on and not minimal mode. */
function policyFor(row: PrefRow): ReviewReminderPolicy {
  const sessionsOn = row.notif_sessions !== false;
  return {
    pushAllowed: sessionsOn,
    emailAllowed: sessionsOn && row.notif_session_emails !== false && !row.notif_minimal_mode,
  };
}

type WhatsAppContact = { phone: string | null; displayName: string | null };
type WhatsAppContext = {
  optedIn: ReadonlySet<string>;
  contacts: ReadonlyMap<string, WhatsAppContact>;
  /** Mutable within a run: each send raises it so one batch cannot pass the cap. */
  sentThisMonth: number;
  sentToday: number;
};

/**
 * Everything the optional WhatsApp channel needs, read once per run. Returns
 * null while the capability is off or the connector is unlinked — the normal
 * state today — so the pipeline pays no extra reads for a channel it cannot use.
 *
 * A failed read is also null, not an exception: a broken optional channel must
 * never stop the push and the email that are the real reminder.
 */
async function loadWhatsAppContext(userIds: string[], now: Date): Promise<WhatsAppContext | null> {
  if (!reviewWhatsAppAvailable()) return null;
  try {
    const optedIn = new Set<string>();
    const contacts = new Map<string, WhatsAppContact>();
    for (const ids of chunked(userIds, ID_CHUNK)) {
      const [prefs, profiles] = await Promise.all([
        supabaseAdmin.from("whatsapp_preferences").select("user_id,opted_in").in("user_id", ids),
        supabaseAdmin
          .from("profiles")
          .select("id,phone,phone_verified_at,display_name")
          .in("id", ids),
      ]);
      if (prefs.error || profiles.error) return null;
      for (const row of (prefs.data ?? []) as { user_id: string; opted_in: boolean }[]) {
        if (row.opted_in) optedIn.add(row.user_id);
      }
      for (const row of (profiles.data ?? []) as {
        id: string;
        phone: string | null;
        phone_verified_at: string | null;
        display_name: string | null;
      }[]) {
        contacts.set(row.id, {
          phone: row.phone_verified_at ? row.phone : null,
          displayName: row.display_name,
        });
      }
    }

    const [monthCount, dayCount] = await Promise.all([
      supabaseAdmin
        .from("whatsapp_message_log")
        .select("id", { count: "exact", head: true })
        .gte("created_at", whatsappMonthStart(now)),
      supabaseAdmin
        .from("whatsapp_message_log")
        .select("id", { count: "exact", head: true })
        .gte("created_at", whatsappDayStart(now)),
    ]);
    if (monthCount.error || dayCount.error) return null;

    return {
      optedIn,
      contacts,
      sentThisMonth: monthCount.count ?? 0,
      sentToday: dayCount.count ?? 0,
    };
  } catch {
    return null;
  }
}

/** A bad stored timezone falls back to the home market rather than failing the run. */
function safeTimeZone(tz: string | null): string {
  if (!tz) return QUIET_HOURS_TZ;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz;
  } catch {
    return QUIET_HOURS_TZ;
  }
}

async function addressFor(
  userId: string,
  cache: Map<string, string | null>,
): Promise<string | null> {
  if (cache.has(userId)) return cache.get(userId) ?? null;
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error) throw new Error("email_lookup_failed");
  const email = data?.user?.email?.trim() || null;
  cache.set(userId, email);
  return email;
}

async function deliver(
  reminder: DueReminder,
  result: ReviewReminderRunResult,
  addresses: Map<string, string | null>,
  whatsapp: WhatsAppContext | null,
): Promise<void> {
  const message = reviewReminderMessage(reminder);

  try {
    const claim = await notifyUsers({
      userIds: [reminder.userId],
      category: "sessions",
      title: message.title,
      body: message.body,
      url: message.link,
      source: "session_review_reminders",
      dedupeKey: reminder.dedupeKey,
    });
    if (claim.history < 1) {
      // Already recorded by an earlier run, or filtered by the recipient's category.
      result.skipped += 1;
      return;
    }
    result.delivered += 1;
  } catch {
    result.failed += 1;
    console.warn("[session-review-reminders] push claim failed", { kind: reminder.kind });
    return;
  }

  const bellOk = await createBellNotification({
    userId: reminder.userId,
    type: "session_review_reminder",
    title: message.title,
    body: message.body,
    link: message.link,
    logTag: `sessionReviewReminder.${reminder.kind}`,
  });
  if (!bellOk) result.bell_failed += 1;

  // Optional fourth channel. Only the first player ask is eligible: a second
  // message would be nagging, and the log's unique triple would refuse it anyway.
  if (whatsapp && reminder.kind === "player_review_prompt") {
    const contact = whatsapp.contacts.get(reminder.userId);
    try {
      const outcome = await dispatchReviewWhatsApp({
        userId: reminder.userId,
        sessionId: reminder.sessionId,
        sessionTitle: reminder.sessionTitle,
        reviewUrl: message.templateData.reviewUrl ?? "",
        displayName: contact?.displayName ?? null,
        phone: contact?.phone ?? null,
        optedIn: whatsapp.optedIn.has(reminder.userId),
        sentThisMonth: whatsapp.sentThisMonth,
        sentToday: whatsapp.sentToday,
      });
      if (outcome.outcome === "sent") {
        result.whatsapp_sent += 1;
        whatsapp.sentThisMonth += 1;
        whatsapp.sentToday += 1;
      } else if (outcome.outcome === "skipped") {
        result.whatsapp_skipped += 1;
      } else if (outcome.outcome === "already") {
        result.whatsapp_already += 1;
      } else {
        result.whatsapp_failed += 1;
      }
    } catch {
      // An optional channel never takes the batch down with it.
      result.whatsapp_failed += 1;
      console.warn("[session-review-reminders] whatsapp dispatch threw", { kind: reminder.kind });
    }
  }

  if (!reminder.channels.email) return;
  try {
    const address = await addressFor(reminder.userId, addresses);
    if (!address) {
      result.email_suppressed += 1;
      return;
    }
    const sent = await sendTransactionalEmailServer({
      templateName: message.templateName,
      recipientEmail: address,
      templateData: message.templateData,
      idempotencyKey: reminder.dedupeKey,
    });
    if (sent.sent) {
      result.emailed += 1;
    } else if (sent.reason === "suppressed") {
      result.email_suppressed += 1;
    } else {
      // The reason text can carry provider detail, so only the kind is logged.
      result.email_failed += 1;
      console.warn("[session-review-reminders] email not sent", { kind: reminder.kind });
    }
  } catch {
    result.email_failed += 1;
    console.warn("[session-review-reminders] email failed", { kind: reminder.kind });
  }
}

export async function runSessionReviewReminders(
  options: { now?: Date } = {},
): Promise<ReviewReminderRunResult> {
  const now = options.now ?? new Date();
  const { rows, hasMore } = await loadCandidateSessions(now);
  const result = emptyResult(rows.length, hasMore);
  if (rows.length === 0) return result;

  const sessionIds = rows.map((row) => row.id);
  const [roster, reviews] = await Promise.all([
    loadParticipants(sessionIds),
    loadReviews(sessionIds),
  ]);

  const participantsBySession = new Map<string, ReviewReminderParticipant[]>();
  for (const row of roster) {
    const list = participantsBySession.get(row.session_id) ?? [];
    list.push({ userId: row.user_id, status: row.status, moderationStatus: row.moderation_status });
    participantsBySession.set(row.session_id, list);
  }
  const reviewerIdsBySession = new Map<string, Set<string>>();
  for (const row of reviews) {
    if (!row.reviewer_id) continue;
    const set = reviewerIdsBySession.get(row.session_id) ?? new Set<string>();
    set.add(row.reviewer_id);
    reviewerIdsBySession.set(row.session_id, set);
  }

  const recipientIds = Array.from(
    new Set([...rows.map((row) => row.host_id), ...roster.map((row) => row.user_id)]),
  ).filter(Boolean);
  const [prefRows, sentDedupeKeys, whatsapp] = await Promise.all([
    loadPrefs(recipientIds),
    loadSentKeys(recipientIds),
    loadWhatsAppContext(recipientIds, now),
  ]);

  const policies = new Map<string, ReviewReminderPolicy>();
  const prefsByUser = new Map<string, PrefRow>();
  for (const row of prefRows) {
    policies.set(row.id, policyFor(row));
    prefsByUser.set(row.id, row);
  }

  const sessions: ReviewReminderSession[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    hostId: row.host_id,
    startAt: row.start_at,
    endAt: row.end_at,
    status: row.status,
    visibility: row.visibility,
  }));

  const due = planReviewReminders({
    now,
    sessions,
    participantsBySession,
    reviewerIdsBySession,
    sentDedupeKeys,
    policies,
    isQuietHours: (userId, at) => {
      const pref = prefsByUser.get(userId);
      if (!pref) return false;
      return isInQuietHours(
        pref.notif_quiet_start,
        pref.notif_quiet_end,
        at,
        safeTimeZone(pref.reminder_timezone),
      );
    },
  });

  const batch = due.slice(0, REVIEW_REMINDER_MAX_DELIVERIES);
  result.planned = due.length;
  result.deferred = due.length - batch.length;

  const addresses = new Map<string, string | null>();
  for (const reminder of batch) {
    await deliver(reminder, result, addresses, whatsapp);
  }
  return result;
}
