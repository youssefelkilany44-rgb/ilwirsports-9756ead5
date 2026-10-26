/**
 * Pure planner for session review reminders.
 *
 * Given a clock, the sessions, their rosters and reviews, the reminders already
 * recorded, and each recipient's preferences, it returns the reminders that are
 * due on this run. It does no I/O. The cron hook reads the facts, calls this,
 * and delivers the result (see reminders.server.ts).
 *
 * Rules (owner brief, 2026-10-26):
 *  - Host and player reminders run only inside their own window (see
 *    REVIEW_REMINDER_SCHEDULE). Windows are half-open: [opens, closes).
 *  - Nothing is planned after the 14-day review window closes.
 *  - Cancelled sessions and "[QA]" sessions get nothing.
 *  - Players are joined or attended participants (not the host) with active
 *    moderation. Waitlisted, left, kicked, blocked and removed people get nothing.
 *  - A player who has reviewed is not asked again. The host is asked for the
 *    follow-up only when fewer than half of the players have reviewed.
 *  - A recipient in their own quiet hours is deferred, not dropped: the reminder
 *    stays due and goes out on a later run while its window is still open.
 *  - Each reminder has a stable dedupe key. A key already recorded in
 *    notification_history is never planned again.
 *  - Session email goes only to a recipient whose session updates are on, so an
 *    email is never sent without the in-app and push record that stops a repeat.
 */
import { REVIEW_WINDOW_MS } from "./window";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const REVIEW_REMINDER_KINDS = [
  "host_headsup",
  "player_headsup",
  "host_share_prompt",
  "host_followup",
  "player_review_prompt",
  "player_final_reminder",
] as const;

export type ReviewReminderKind = (typeof REVIEW_REMINDER_KINDS)[number];
export type ReviewReminderAudience = "host" | "player";

export const REVIEW_REMINDER_AUDIENCE: Record<ReviewReminderKind, ReviewReminderAudience> = {
  host_headsup: "host",
  player_headsup: "player",
  host_share_prompt: "host",
  host_followup: "host",
  player_review_prompt: "player",
  player_final_reminder: "player",
};

type ScheduleRule = {
  /** Which session time the offsets are measured from. */
  anchor: "start" | "end";
  /** Window opens this many ms after the anchor (negative = before it). */
  fromMs: number;
  /** Window closes at this offset from the anchor (exclusive). */
  untilMs: number;
};

export const REVIEW_REMINDER_SCHEDULE: Record<ReviewReminderKind, ScheduleRule> = {
  host_headsup: { anchor: "start", fromMs: -24 * HOUR_MS, untilMs: 0 },
  player_headsup: { anchor: "start", fromMs: -12 * HOUR_MS, untilMs: 0 },
  host_share_prompt: { anchor: "end", fromMs: 10 * MINUTE_MS, untilMs: 6 * HOUR_MS },
  host_followup: { anchor: "end", fromMs: 24 * HOUR_MS, untilMs: 3 * DAY_MS },
  player_review_prompt: { anchor: "end", fromMs: 30 * MINUTE_MS, untilMs: 3 * DAY_MS },
  player_final_reminder: { anchor: "end", fromMs: 3 * DAY_MS, untilMs: REVIEW_WINDOW_MS },
};

export const REVIEW_REMINDER_KEY_PREFIX = "session_review_reminder:";

/** Stable dedupe key: one reminder of one kind, for one session, to one user. */
export function reviewReminderDedupeKey(kind: ReviewReminderKind, sessionId: string, userId: string): string {
  return `${REVIEW_REMINDER_KEY_PREFIX}${kind}:${sessionId}:${userId}`;
}

export type ReviewReminderSession = {
  id: string;
  title: string | null;
  hostId: string;
  /** ISO instant. */
  startAt: string;
  /** ISO instant, or null when the session has no end time yet. */
  endAt: string | null;
  status: string;
  visibility: string;
  /** Explicit QA marker. The "[QA]" title prefix is checked as well. */
  isQa?: boolean;
};

export type ReviewReminderParticipant = {
  userId: string;
  /** participant_status: joined | waitlist | left | kicked | attended. */
  status: string;
  /** moderation_status: active | blocked | removed. Null or missing counts as active. */
  moderationStatus?: string | null;
};

/** Per-recipient preferences. A recipient with no row is allowed, as notifyUsers allows them. */
export type ReviewReminderPolicy = {
  /** Session updates are on (notif_sessions is not off). Gates in-app and push, and email too. */
  pushAllowed: boolean;
  /** Session email is on: not opted out, session updates on, not in minimal mode. */
  emailAllowed: boolean;
};

export type ReviewReminderChannels = {
  inApp: boolean;
  push: boolean;
  email: boolean;
};

export type DueReminder = {
  kind: ReviewReminderKind;
  audience: ReviewReminderAudience;
  sessionId: string;
  userId: string;
  dedupeKey: string;
  /** The instant this reminder's window opened. */
  windowOpensAt: string;
  channels: ReviewReminderChannels;
  sessionTitle: string;
  /** True only for public sessions, which get a public story page. */
  publicStory: boolean;
  sessionStartAt: string;
  sessionEndAt: string | null;
};

export type PlanReviewRemindersInput = {
  now: Date;
  sessions: ReviewReminderSession[];
  participantsBySession: ReadonlyMap<string, readonly ReviewReminderParticipant[]>;
  /** User ids that have reviewed each session. */
  reviewerIdsBySession: ReadonlyMap<string, ReadonlySet<string>>;
  /** Full dedupe keys already recorded in notification_history. */
  sentDedupeKeys: ReadonlySet<string>;
  policies: ReadonlyMap<string, ReviewReminderPolicy>;
  /** True when `now` falls inside the recipient's own quiet hours. */
  isQuietHours: (userId: string, now: Date) => boolean;
};

const DEFAULT_POLICY: ReviewReminderPolicy = { pushAllowed: true, emailAllowed: true };
const PLAYER_STATUSES = new Set(["joined", "attended"]);

/** "[QA]" titles (any case) and the explicit flag are both test sessions. */
export function isQaSession(session: Pick<ReviewReminderSession, "title" | "isQa">): boolean {
  return session.isQa === true || /^\s*\[qa\]/i.test(session.title ?? "");
}

/** Joined or attended players, excluding the host and anyone not active. Unique, roster order kept. */
function playersOf(session: ReviewReminderSession, roster: readonly ReviewReminderParticipant[]): string[] {
  const seen = new Set<string>();
  for (const row of roster) {
    if (!row.userId || row.userId === session.hostId) continue;
    if (!PLAYER_STATUSES.has(row.status)) continue;
    if ((row.moderationStatus ?? "active") !== "active") continue;
    seen.add(row.userId);
  }
  return [...seen];
}

export function planReviewReminders(input: PlanReviewRemindersInput): DueReminder[] {
  const now = input.now.getTime();
  const due: DueReminder[] = [];

  for (const session of input.sessions) {
    if (!session.hostId) continue;
    if (session.status === "cancelled" || isQaSession(session)) continue;
    const startMs = Date.parse(session.startAt);
    if (!Number.isFinite(startMs)) continue;
    const endParsed = session.endAt ? Date.parse(session.endAt) : Number.NaN;
    const hasEnd = Number.isFinite(endParsed);

    const players = playersOf(session, input.participantsBySession.get(session.id) ?? []);
    const reviewers = input.reviewerIdsBySession.get(session.id) ?? new Set<string>();
    const reviewedPlayers = players.filter((id) => reviewers.has(id)).length;
    const sessionTitle = session.title?.trim() || "your session";
    const publicStory = session.visibility === "public";
    const sessionEndAt = hasEnd ? new Date(endParsed).toISOString() : null;

    for (const kind of REVIEW_REMINDER_KINDS) {
      const rule = REVIEW_REMINDER_SCHEDULE[kind];
      if (rule.anchor === "end" && !hasEnd) continue;
      const anchorMs = rule.anchor === "start" ? startMs : endParsed;
      const opensMs = anchorMs + rule.fromMs;
      const closesMs = anchorMs + rule.untilMs;
      if (now < opensMs || now >= closesMs) continue;

      if (kind === "host_share_prompt" && players.length === 0) continue;
      if (kind === "host_followup" && !(players.length > 0 && reviewedPlayers * 2 < players.length)) continue;

      const audience = REVIEW_REMINDER_AUDIENCE[kind];
      const recipients = audience === "host"
        ? [session.hostId]
        : players.filter((userId) => !reviewers.has(userId));

      for (const userId of recipients) {
        const dedupeKey = reviewReminderDedupeKey(kind, session.id, userId);
        if (input.sentDedupeKeys.has(dedupeKey)) continue;
        const policy = input.policies.get(userId) ?? DEFAULT_POLICY;
        if (!policy.pushAllowed) continue;
        if (input.isQuietHours(userId, input.now)) continue;
        due.push({
          kind,
          audience,
          sessionId: session.id,
          userId,
          dedupeKey,
          windowOpensAt: new Date(opensMs).toISOString(),
          channels: {
            inApp: true,
            push: true,
            email: policy.emailAllowed,
          },
          sessionTitle,
          publicStory,
          sessionStartAt: new Date(startMs).toISOString(),
          sessionEndAt,
        });
      }
    }
  }

  return due;
}
