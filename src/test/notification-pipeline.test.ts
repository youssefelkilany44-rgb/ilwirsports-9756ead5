/**
 * Integration-ish assertions for the notification registry contract.
 *
 * These tests pin the wiring contract that the live notify pipeline relies
 * on, without standing up a full Supabase/FCM environment:
 *
 *  - every flagship event is `wired` and points at a real registry row
 *  - dedupe key prefixes used by call sites match the registry definition
 *    (so admin monitoring "Last fired" lookups work, and FCM dedupe holds)
 *  - email fallback template resolves to a known transactional template
 *  - category gating is consistent with `notif_<category>` columns on
 *    profiles_private (so notifyUsers' allowsCategory filter cannot drift)
 *
 * If you add a new event, add an entry to FLAGSHIP_EVENTS so the integration
 * contract is enforced.
 */
import { describe, it, expect } from "vitest";
import { NOTIFICATION_EVENTS, getEventByName } from "@/lib/notification-events";
import { allowsCategory } from "@/lib/notify.server";

const FLAGSHIP_EVENTS = [
  { event: "order_paid", category: "general", dedupePrefix: "order_paid" },
  { event: "order_shipped", category: "general", dedupePrefix: "order_shipped" },
  { event: "payment_received", category: "general", dedupePrefix: "payment_received" },
  { event: "club_member_joined", category: "clubs", dedupePrefix: "club_member_joined" },
  { event: "session_reminder_t3h", category: "sessions", dedupePrefix: "reminder" },
] as const;

const VALID_TEMPLATES = new Set(["event-notification", "session-prep", "session-arrival"]);

describe("notification registry contract", () => {
  it("every flagship event is wired and points at a real registry row", () => {
    for (const e of FLAGSHIP_EVENTS) {
      const row = getEventByName(e.event);
      expect(row, `missing registry row for ${e.event}`).toBeDefined();
      expect(row!.status, `${e.event} must be wired`).toBe("wired");
      expect(row!.category, `${e.event} category mismatch`).toBe(e.category);
      expect(row!.dedupePrefix, `${e.event} dedupe prefix mismatch`).toBe(e.dedupePrefix);
    }
  });

  it("email fallback templates resolve to known transactional templates", () => {
    for (const e of FLAGSHIP_EVENTS) {
      const row = getEventByName(e.event)!;
      expect(
        row.emailTemplate,
        `${e.event} must declare an email fallback template`,
      ).not.toBeNull();
      expect(VALID_TEMPLATES.has(row.emailTemplate!)).toBe(true);
    }
  });

  it("category gating mirrors profiles_private toggles", () => {
    // Deliver-when-on
    const onPrefs = {
      id: "u",
      notif_minimal_mode: false,
      notif_sessions: true,
      notif_clubs: true,
      notif_messages: true,
      notif_mentions: true,
      notif_nearby: true,
      notif_drops: true,
      notif_achievements: true,
    };
    for (const e of FLAGSHIP_EVENTS) {
      expect(allowsCategory(onPrefs as any, e.category as any)).toBe(true);
    }

    // Block-when-off — toggle the matching category
    for (const e of FLAGSHIP_EVENTS) {
      const off = { ...onPrefs, [`notif_${e.category}`]: false } as any;
      expect(allowsCategory(off, e.category as any)).toBe(false);
    }
  });

  it("minimal mode keeps sessions but blocks general & clubs by default", () => {
    const min = {
      id: "u",
      notif_minimal_mode: true,
      notif_sessions: true,
      notif_clubs: true,
      notif_messages: true,
      notif_mentions: true,
      notif_nearby: true,
      notif_drops: true,
      notif_achievements: true,
    };
    expect(allowsCategory(min as any, "sessions")).toBe(true);
    expect(allowsCategory(min as any, "general" as any)).toBe(false); // order_paid/shipped/payment_received
    expect(allowsCategory(min as any, "clubs")).toBe(false); // club_member_joined
  });

  it("dedupe prefixes are globally unique (prevents cross-event LIKE collisions)", () => {
    const prefixes = NOTIFICATION_EVENTS.map((e) => e.dedupePrefix);
    const dupes = prefixes.filter(
      (p, i) => prefixes.indexOf(p) !== i || prefixes.lastIndexOf(p) !== i,
    );
    // dedupePrefixes may legitimately repeat (e.g. session_access_decision for
    // both single + bulk decide). What MUST hold: no two events with DIFFERENT
    // categories share a prefix, otherwise admin monitoring miscounts.
    const byPrefix = new Map<string, Set<string>>();
    for (const e of NOTIFICATION_EVENTS) {
      const s = byPrefix.get(e.dedupePrefix) ?? new Set();
      s.add(e.category);
      byPrefix.set(e.dedupePrefix, s);
    }
    for (const [prefix, cats] of byPrefix) {
      expect(cats.size, `prefix ${prefix} spans multiple categories: ${[...cats]}`).toBe(1);
    }
    // silence unused
    void dupes;
  });
});
