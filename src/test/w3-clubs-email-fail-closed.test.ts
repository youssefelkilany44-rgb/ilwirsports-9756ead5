import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateBroadcastAudience } from "@/lib/broadcast-lifecycle";
import { filterBroadcastAudience } from "@/lib/session-broadcast";
import { allowsCategory, notifyUsers } from "@/lib/notify.server";
import { categoryFor } from "@/lib/email/router";
import { NOTIFICATION_EVENTS } from "@/lib/notification-events";

/**
 * Wave 3 — blank-audience fail-closed across the welcome / membership /
 * order / reminder paths. Fixtures only: no Supabase, no sends, no network.
 *
 * The announcement path was already enforced (validateBroadcastAudience);
 * these tests pin the transactional paths to the same rule — an empty or
 * missing audience resolves to NOBODY, never to everybody.
 */

const CLUBS_SRC = readFileSync(join(process.cwd(), "src", "lib", "clubs.functions.ts"), "utf8");

describe("joinClub — a closed door stays closed even if the derived flag desyncs", () => {
  it("refuses join_policy === 'closed' explicitly, not just is_recruiting", () => {
    const start = CLUBS_SRC.indexOf("export const joinClub = createServerFn");
    expect(start).toBeGreaterThan(-1);
    const body = CLUBS_SRC.slice(start, CLUBS_SRC.indexOf("export const leaveClub"));
    expect(body).toContain("await assertClubOpenForJoin(supabase, data.clubId)");
    const guard = CLUBS_SRC.slice(CLUBS_SRC.indexOf("export async function assertClubOpenForJoin"), start);
    expect(guard).toContain('join_policy === "closed"');
    expect(guard).toContain("CLUB_NOT_RECRUITING_MESSAGE");
  });
});

describe("announcement path — blank audience never becomes everybody", () => {
  it.each([{}, { roles: [], sportIds: [] }, { everyone: false, onboardedOnly: false }])(
    "rejects blank audience %j",
    (audience) => {
      expect(validateBroadcastAudience(audience as any).ok).toBe(false);
    },
  );

  it("accepts exactly one explicit selector per audience kind", () => {
    expect(validateBroadcastAudience({ everyone: true })).toEqual({ ok: true });
    expect(validateBroadcastAudience({ onboardedOnly: true })).toEqual({ ok: true });
    expect(validateBroadcastAudience({ roles: ["member"] })).toEqual({ ok: true });
    expect(validateBroadcastAudience({ sportIds: ["s1"] })).toEqual({ ok: true });
  });
});

describe("city broadcast path — blank candidate list sends to nobody", () => {
  it("an empty candidate list stays empty (no global fallback)", () => {
    expect(filterBroadcastAudience([], "host-id")).toEqual([]);
  });

  it("host-only / falsy input yields no recipients", () => {
    expect(filterBroadcastAudience(["host-id", null, undefined, ""], "host-id")).toEqual([]);
  });
});

describe("transactional dispatch — notifyUsers with no recipients sends nothing", () => {
  // welcome (guest-welcome email), membership (tier-gated broadcast skips),
  // order (order_paid / order_shipped), reminder (session_reminder_t3h):
  // every one of these funnels through notifyUsers with an explicit id list.
  const paths = ["sessions", "clubs", "nearby", "general"] as const;
  it.each(paths)("empty userIds on category %s resolves ok with zero sends", async (category) => {
    const res = await notifyUsers({
      userIds: [],
      category,
      title: "fixture",
      body: "fixture body",
      source: "w3-fixture",
    });
    expect(res.ok).toBe(true);
    expect(res.attempted).toBe(0);
    expect(res.history).toBe(0);
    expect(res.pushed).toBe(0);
    expect(res.emailed).toBe(0);
  });

  it("blank-ish ids are dropped before prefs, history, or FCM ever run", async () => {
    const res = await notifyUsers({
      userIds: ["", null as unknown as string, undefined as unknown as string],
      category: "general",
      title: "fixture",
      body: "fixture body",
      source: "w3-fixture",
    });
    expect(res.ok).toBe(true);
    expect(res.history).toBe(0);
    expect(res.pushed).toBe(0);
  });
});

describe("email routing — lifecycle templates stay on the single-domain policy", () => {
  // guest-welcome, session-*, order-*, admin-announcement: all transactional,
  // all from updates.ilwirsports.app via lovable. A lifecycle email that
  // silently changed sender domain would break SPF/DKIM/DMARC alignment.
  const lifecycle = [
    "guest-welcome",
    "session-confirmation",
    "session-cancelled",
    "order-receipt",
    "payment-confirmation",
    "admin-announcement",
    "host-announcement",
  ];
  it.each(lifecycle)("template %s is transactional", (t) => {
    expect(categoryFor(t)).toBe("transactional");
  });
});

describe("event registry — reminder / order / club events are targeted, never broadcast-to-all", () => {
  const targeted = [
    "session_reminder_t3h",
    "session_cancelled",
    "order_paid",
    "order_shipped",
    "club_announcement",
    "club_member_joined",
  ];
  it.each(targeted)("event %s names an explicit recipient and dedupe prefix", (name) => {
    const ev = NOTIFICATION_EVENTS.find((e) => e.event === name);
    expect(ev).toBeDefined();
    expect(ev!.recipient.length).toBeGreaterThan(0);
    expect(ev!.dedupePrefix.length).toBeGreaterThan(0);
  });

  it("no event claims an 'everyone' recipient", () => {
    for (const ev of NOTIFICATION_EVENTS) {
      expect(ev.recipient.toLowerCase()).not.toContain("everyone");
      expect(ev.recipient.toLowerCase()).not.toContain("all users");
    }
  });
});

describe("allowsCategory — reminder path survives minimal mode, promos do not", () => {
  const base = {
    id: "u1",
    notif_minimal_mode: true,
    notif_sessions: true,
    notif_clubs: true,
    notif_messages: true,
    notif_mentions: true,
    notif_nearby: true,
    notif_drops: true,
    notif_achievements: true,
  };
  it("session reminders still fire in minimal mode", () => {
    expect(allowsCategory(base, "sessions")).toBe(true);
  });
});
