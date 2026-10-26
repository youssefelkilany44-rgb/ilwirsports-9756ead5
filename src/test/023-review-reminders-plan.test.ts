import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  REVIEW_REMINDER_KINDS,
  planReviewReminders,
  reviewReminderDedupeKey,
  type DueReminder,
  type PlanReviewRemindersInput,
  type ReviewReminderParticipant,
  type ReviewReminderSession,
} from "@/lib/session-review/reminders";
import { REVIEW_WINDOW_DAYS, formatMytLabel, reviewWindowFor } from "@/lib/session-review/window";

// Expected values come from the rules in the owner brief, not from the code under test.
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// 2026-11-07 10:00 UTC is 18:00 in Malaysia. A fixed clock keeps every window exact.
const START = Date.UTC(2026, 10, 7, 10, 0);
const END = START + 2 * HOUR;
const HOST = "host-1";
const SESSION_ID = "11111111-1111-4111-8111-111111111111";

const iso = (ms: number) => new Date(ms).toISOString();

const session = (over: Partial<ReviewReminderSession> = {}): ReviewReminderSession => ({
  id: SESSION_ID,
  title: "Saturday futsal",
  hostId: HOST,
  startAt: iso(START),
  endAt: iso(END),
  status: "scheduled",
  visibility: "public",
  ...over,
});

const roster: ReviewReminderParticipant[] = [
  { userId: "p-joined", status: "joined" },
  { userId: "p-attended", status: "attended" },
  { userId: "p-waitlist", status: "waitlist" },
  { userId: "p-kicked", status: "kicked" },
  { userId: "p-left", status: "left" },
  { userId: "p-removed", status: "joined", moderationStatus: "removed" },
  { userId: HOST, status: "attended" },
];

function planWith(
  sessions: ReviewReminderSession[],
  now: number,
  over: Partial<PlanReviewRemindersInput> = {},
): DueReminder[] {
  return planReviewReminders({
    now: new Date(now),
    sessions,
    participantsBySession: new Map([[SESSION_ID, roster]]),
    reviewerIdsBySession: new Map(),
    sentDedupeKeys: new Set(),
    policies: new Map(),
    isQuietHours: () => false,
    ...over,
  });
}

const run = (now: number, over: Partial<PlanReviewRemindersInput> = {}) =>
  planWith([session()], now, over);

const recipients = (list: DueReminder[], kind: string) =>
  list.filter((r) => r.kind === kind).map((r) => r.userId).sort();

describe("review reminders: timing windows", () => {
  it("host_headsup opens 24 hours before the start and closes at the start", () => {
    expect(recipients(run(START - 24 * HOUR), "host_headsup")).toEqual([HOST]);
    expect(recipients(run(START - 24 * HOUR - 1), "host_headsup")).toEqual([]);
    expect(recipients(run(START - 1), "host_headsup")).toEqual([HOST]);
    expect(recipients(run(START), "host_headsup")).toEqual([]);
  });

  it("player_headsup opens 12 hours before the start for joined and attended players only", () => {
    expect(recipients(run(START - 12 * HOUR), "player_headsup")).toEqual(["p-attended", "p-joined"]);
    expect(recipients(run(START - 12 * HOUR - 1), "player_headsup")).toEqual([]);
    expect(recipients(run(START), "player_headsup")).toEqual([]);
  });

  it("host_share_prompt is due from end + 10 minutes until end + 6 hours", () => {
    expect(recipients(run(END + 10 * MIN), "host_share_prompt")).toEqual([HOST]);
    expect(recipients(run(END + 9 * MIN), "host_share_prompt")).toEqual([]);
    expect(recipients(run(END + 6 * HOUR - 1), "host_share_prompt")).toEqual([HOST]);
    expect(recipients(run(END + 6 * HOUR), "host_share_prompt")).toEqual([]);
  });

  it("player_review_prompt is due from end + 30 minutes until end + 3 days", () => {
    expect(recipients(run(END + 30 * MIN), "player_review_prompt")).toEqual(["p-attended", "p-joined"]);
    expect(recipients(run(END + 29 * MIN), "player_review_prompt")).toEqual([]);
    expect(recipients(run(END + 3 * DAY - 1), "player_review_prompt")).toEqual(["p-attended", "p-joined"]);
    expect(recipients(run(END + 3 * DAY), "player_review_prompt")).toEqual([]);
  });

  it("player_final_reminder runs from end + 3 days until the review window closes", () => {
    expect(recipients(run(END + 3 * DAY - 1), "player_final_reminder")).toEqual([]);
    expect(recipients(run(END + 3 * DAY), "player_final_reminder")).toEqual(["p-attended", "p-joined"]);
    expect(recipients(run(END + REVIEW_WINDOW_DAYS * DAY - 1), "player_final_reminder")).toEqual([
      "p-attended",
      "p-joined",
    ]);
    expect(recipients(run(END + REVIEW_WINDOW_DAYS * DAY), "player_final_reminder")).toEqual([]);
  });

  it("host_followup is due from end + 24 hours", () => {
    expect(recipients(run(END + 24 * HOUR - 1), "host_followup")).toEqual([]);
    expect(recipients(run(END + 24 * HOUR), "host_followup")).toEqual([HOST]);
  });

  it("nothing is planned before the first window opens", () => {
    expect(run(START - 3 * DAY)).toEqual([]);
  });

  it("nothing is planned once the 14-day review window has closed", () => {
    expect(run(END + REVIEW_WINDOW_DAYS * DAY)).toEqual([]);
    expect(run(END + (REVIEW_WINDOW_DAYS + 5) * DAY)).toEqual([]);
  });

  it("reports the instant each window opened, for logs and copy", () => {
    const [hostHeadsup] = run(START - 24 * HOUR).filter((r) => r.kind === "host_headsup");
    expect(hostHeadsup.windowOpensAt).toBe(iso(START - 24 * HOUR));
    expect(hostHeadsup.sessionStartAt).toBe(iso(START));
    expect(hostHeadsup.sessionEndAt).toBe(iso(END));
  });
});

describe("review reminders: the host follow-up rule", () => {
  const fourPlayers: ReviewReminderParticipant[] = [
    { userId: "a", status: "joined" },
    { userId: "b", status: "joined" },
    { userId: "c", status: "attended" },
    { userId: "d", status: "attended" },
    { userId: HOST, status: "attended" },
  ];
  const followupFor = (reviewers: string[]) =>
    planReviewReminders({
      now: new Date(END + 25 * HOUR),
      sessions: [session()],
      participantsBySession: new Map([[SESSION_ID, fourPlayers]]),
      reviewerIdsBySession: new Map([[SESSION_ID, new Set(reviewers)]]),
      sentDedupeKeys: new Set(),
      policies: new Map(),
      isQuietHours: () => false,
    }).filter((r) => r.kind === "host_followup");

  it("is due when fewer than half of the players have reviewed", () => {
    expect(followupFor(["a"]).map((r) => r.userId)).toEqual([HOST]);
    expect(followupFor([]).map((r) => r.userId)).toEqual([HOST]);
  });

  it("is not due when exactly half or more of the players have reviewed", () => {
    expect(followupFor(["a", "b"])).toEqual([]);
    expect(followupFor(["a", "b", "c"])).toEqual([]);
  });

  it("is not due when the session had no players to ask", () => {
    const plan = planReviewReminders({
      now: new Date(END + 25 * HOUR),
      sessions: [session()],
      participantsBySession: new Map([[SESSION_ID, [{ userId: HOST, status: "attended" }]]]),
      reviewerIdsBySession: new Map(),
      sentDedupeKeys: new Set(),
      policies: new Map(),
      isQuietHours: () => false,
    });
    expect(plan.filter((r) => r.kind === "host_followup")).toEqual([]);
    expect(plan.filter((r) => r.kind === "host_share_prompt")).toEqual([]);
  });
});

describe("review reminders: who is excluded", () => {
  const sampleTimes = [START - 12 * HOUR, START - 1, END + 30 * MIN, END + 3 * DAY, END + 13 * DAY];

  it("never reminds waitlisted, kicked, left or moderation-removed participants", () => {
    const reminded = sampleTimes.flatMap((t) => run(t).map((r) => r.userId));
    for (const excluded of ["p-waitlist", "p-kicked", "p-left", "p-removed"]) {
      expect(reminded).not.toContain(excluded);
    }
  });

  it("never sends a player reminder to the host", () => {
    const playerKinds = REVIEW_REMINDER_KINDS.filter((kind) => kind.startsWith("player_"));
    for (const t of sampleTimes) {
      for (const r of run(t)) {
        if (playerKinds.includes(r.kind)) expect(r.userId).not.toBe(HOST);
      }
    }
  });

  it("does not remind players who have already reviewed", () => {
    const list = run(END + 30 * MIN, { reviewerIdsBySession: new Map([[SESSION_ID, new Set(["p-joined"])]]) });
    expect(recipients(list, "player_review_prompt")).toEqual(["p-attended"]);
    const later = run(END + 3 * DAY, { reviewerIdsBySession: new Map([[SESSION_ID, new Set(["p-joined"])]]) });
    expect(recipients(later, "player_final_reminder")).toEqual(["p-attended"]);
  });

  it("plans nothing for a cancelled session at any time", () => {
    for (const t of sampleTimes) {
      expect(planWith([session({ status: "cancelled" })], t)).toEqual([]);
    }
  });

  it("plans nothing for a [QA] session, by title or by explicit flag", () => {
    for (const t of sampleTimes) {
      expect(planWith([session({ title: "[QA] Futsal smoke" })], t)).toEqual([]);
      expect(planWith([session({ title: "  [qa] lowercase check" })], t)).toEqual([]);
      expect(planWith([session({ isQa: true })], t)).toEqual([]);
    }
  });

  it("still reminds the host and joined players of a private session", () => {
    const list = planWith([session({ visibility: "private" })], START - 12 * HOUR);
    expect(recipients(list, "host_headsup")).toEqual([HOST]);
    expect(recipients(list, "player_headsup")).toEqual(["p-attended", "p-joined"]);
    expect(list.every((r) => r.publicStory === false)).toBe(true);
  });

  it("marks only public sessions as having a public story page", () => {
    const list = planWith([session({ visibility: "public" })], START - 12 * HOUR);
    expect(list.every((r) => r.publicStory === true)).toBe(true);
  });

  it("a session without an end time gets only the headsup reminders", () => {
    const before = planWith([session({ endAt: null })], START - 1 * HOUR);
    expect([...new Set(before.map((r) => r.kind))].sort()).toEqual(["host_headsup", "player_headsup"]);
    expect(before.some((r) => r.kind.endsWith("review_prompt") || r.kind === "host_share_prompt")).toBe(false);
    expect(planWith([session({ endAt: null })], END + 30 * MIN)).toEqual([]);
  });
});

describe("review reminders: dedupe", () => {
  it("builds the stable dedupe key from kind, session and user", () => {
    expect(reviewReminderDedupeKey("player_review_prompt", SESSION_ID, "p-joined")).toBe(
      `session_review_reminder:player_review_prompt:${SESSION_ID}:p-joined`,
    );
    const [first] = run(END + 30 * MIN).filter((r) => r.userId === "p-joined");
    expect(first.dedupeKey).toBe(reviewReminderDedupeKey("player_review_prompt", SESSION_ID, "p-joined"));
  });

  it("does not plan a reminder whose key is already recorded in notification history", () => {
    const sent = new Set([reviewReminderDedupeKey("player_review_prompt", SESSION_ID, "p-joined")]);
    const list = run(END + 30 * MIN, { sentDedupeKeys: sent });
    expect(recipients(list, "player_review_prompt")).toEqual(["p-attended"]);
  });

  it("keeps dedupe per kind: a sent review prompt does not suppress the final reminder", () => {
    const sent = new Set([reviewReminderDedupeKey("player_review_prompt", SESSION_ID, "p-joined")]);
    const list = run(END + 3 * DAY, { sentDedupeKeys: sent });
    expect(recipients(list, "player_final_reminder")).toEqual(["p-attended", "p-joined"]);
  });
});

describe("review reminders: quiet hours, opt-outs and channels", () => {
  it("defers a reminder while the recipient is in quiet hours and sends it once the quiet window ends", () => {
    const quietNow = START - 12 * HOUR;
    const quiet = run(quietNow, { isQuietHours: (uid) => uid === "p-joined" });
    expect(recipients(quiet, "player_headsup")).toEqual(["p-attended"]);

    const later = run(quietNow + 1 * HOUR, { isQuietHours: () => false });
    expect(recipients(later, "player_headsup")).toEqual(["p-attended", "p-joined"]);
  });

  it("plans nothing, not even email, for a recipient who has session updates switched off", () => {
    const policies = new Map([["p-joined", { pushAllowed: false, emailAllowed: true }]]);
    for (const t of [START - 12 * HOUR, END + 30 * MIN, END + 3 * DAY]) {
      expect(run(t, { policies }).map((r) => r.userId)).not.toContain("p-joined");
    }
  });

  it("keeps the in-app and push channels but drops email when session email is opted out", () => {
    const policies = new Map([["p-joined", { pushAllowed: true, emailAllowed: false }]]);
    const [reminder] = run(START - 12 * HOUR, { policies }).filter((r) => r.userId === "p-joined");
    expect(reminder.channels).toEqual({ inApp: true, push: true, email: false });
  });

  it("treats a recipient with no preference row as allowed on every channel", () => {
    const [reminder] = run(START - 12 * HOUR).filter((r) => r.userId === "p-joined");
    expect(reminder.channels).toEqual({ inApp: true, push: true, email: true });
  });
});

describe("review reminders: the planner stays pure", () => {
  const pureModules = [
    "src/lib/session-review/reminders.ts",
    "src/lib/session-review/window.ts",
    "src/lib/session-review/copy.ts",
  ];

  it.each(pureModules)("%s imports no server, database, mail or Node built-in code", (file) => {
    const text = readFileSync(file, "utf8");
    const specifiers = [...text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]);
    const forbidden = /(^node:|@\/integrations|\.server(\/|$)|email\/send|supabase|^(fs|path|crypto|os)$)/i;
    expect(specifiers.filter((s) => forbidden.test(s)), `${file} imports server-side code`).toEqual([]);
  });

  it("mirrors the 14-day review window that the session review route enforces", () => {
    const route = readFileSync("src/lib/session-reviews.functions.ts", "utf8");
    expect(route).toContain("export const REVIEW_WINDOW_DAYS = 14;");
    expect(REVIEW_WINDOW_DAYS).toBe(14);
  });
});

describe("review window state and the MYT label", () => {
  const closeAt = END + REVIEW_WINDOW_DAYS * DAY;

  it("is not open before the session ends", () => {
    expect(reviewWindowFor({ endAt: iso(END), status: "scheduled", now: new Date(END - 1) })).toEqual({
      state: "not_open",
      opensAt: iso(END),
      closesAt: iso(closeAt),
    });
  });

  it("is open from the end through the 14th day, and closed after it", () => {
    expect(reviewWindowFor({ endAt: iso(END), status: "completed", now: new Date(END) }).state).toBe("open");
    expect(reviewWindowFor({ endAt: iso(END), status: "completed", now: new Date(closeAt) }).state).toBe("open");
    expect(reviewWindowFor({ endAt: iso(END), status: "completed", now: new Date(closeAt + 1) }).state).toBe(
      "closed",
    );
  });

  it("reports cancelled sessions as cancelled", () => {
    expect(reviewWindowFor({ endAt: iso(END), status: "cancelled", now: new Date(END + HOUR) }).state).toBe(
      "cancelled",
    );
  });

  it("has no open time when the session has no end time", () => {
    expect(reviewWindowFor({ endAt: null, status: "scheduled", now: new Date(END) })).toEqual({
      state: "not_open",
      opensAt: null,
      closesAt: null,
    });
  });

  it("formats a UTC instant in Malaysia time (10:00 UTC is 18:00 MYT)", () => {
    expect(formatMytLabel(iso(START))).toBe("7 Nov 2026, 18:00 MYT");
  });
});
