import { describe, it, expect } from "vitest";
import { allowsCategory, type NotifyCategory } from "@/lib/notify.server";
import { checkNoPii, categoryForSessionType } from "@/lib/notification-matrix";

type P = Parameters<typeof allowsCategory>[0];

const fullPrefs = (over: Partial<NonNullable<P>> = {}): NonNullable<P> => ({
  id: "u1",
  notif_minimal_mode: false,
  notif_sessions: true,
  notif_clubs: true,
  notif_messages: true,
  notif_mentions: true,
  notif_nearby: true,
  notif_drops: true,
  notif_achievements: true,
  notif_promos: true,
  notif_orders: true,
  notif_deen: true,
  notif_host_updates: true,
  notif_referrals: true,
  ...over,
});

describe("notification preferences defaults", () => {
  it("requires explicit promo opt-in when prefs are missing but preserves other defaults", () => {
    const cats: NotifyCategory[] = [
      "sessions",
      "clubs",
      "messages",
      "mentions",
      "nearby",
      "drops",
      "achievements",
      "promos",
      "orders",
      "deen",
      "host_updates",
      "referrals",
      "general",
    ];
    for (const c of cats) {
      expect(allowsCategory(undefined, c)).toBe(c !== "promos" && c !== "drops");
    }
  });

  it("requires notif_promos to be explicitly true", () => {
    expect(allowsCategory(fullPrefs({ notif_promos: true }), "promos")).toBe(true);
    expect(allowsCategory(fullPrefs({ notif_promos: false }), "promos")).toBe(false);
    expect(allowsCategory(fullPrefs({ notif_promos: null }), "promos")).toBe(false);
    expect(
      allowsCategory({ id: "u1", notif_minimal_mode: false } as NonNullable<P>, "promos"),
    ).toBe(false);
  });

  it("requires both general promo consent and store-drop preference for direct drops", () => {
    expect(allowsCategory(fullPrefs(), "drops")).toBe(true);
    expect(allowsCategory(fullPrefs({ notif_promos: false }), "drops")).toBe(false);
    expect(allowsCategory(fullPrefs({ notif_drops: false }), "drops")).toBe(false);
    expect(allowsCategory({ id: "u1", notif_minimal_mode: false } as NonNullable<P>, "drops")).toBe(false);
  });

  it("respects explicit false per category", () => {
    expect(allowsCategory(fullPrefs({ notif_promos: false }), "promos")).toBe(false);
    expect(allowsCategory(fullPrefs({ notif_orders: false }), "orders")).toBe(false);
    expect(allowsCategory(fullPrefs({ notif_deen: false }), "deen")).toBe(false);
    expect(allowsCategory(fullPrefs({ notif_host_updates: false }), "host_updates")).toBe(false);
    expect(allowsCategory(fullPrefs({ notif_referrals: false }), "referrals")).toBe(false);
  });

  it("minimal mode only lets critical categories through", () => {
    const p = fullPrefs({ notif_minimal_mode: true });
    expect(allowsCategory(p, "sessions")).toBe(true);
    expect(allowsCategory(p, "messages")).toBe(true);
    expect(allowsCategory(p, "mentions")).toBe(true);
    expect(allowsCategory(p, "promos")).toBe(false);
    expect(allowsCategory(p, "orders")).toBe(false);
    expect(allowsCategory(p, "deen")).toBe(false);
    expect(allowsCategory(p, "host_updates")).toBe(false);
  });
});

describe("no-PII payload guard", () => {
  it("passes clean payloads", () => {
    expect(
      checkNoPii({ title: "New drop", body: "Fresh boots at 20% off", url: "/store/boots" }).ok,
    ).toBe(true);
  });
  it("rejects emails", () => {
    const r = checkNoPii({ title: "hi", body: "Reply to admin@ilwir.app", url: null });
    expect(r.ok).toBe(false);
  });
  it("rejects phone numbers", () => {
    const r = checkNoPii({ title: "hi", body: "Call +60 12-345 6789 now", url: null });
    expect(r.ok).toBe(false);
  });
  it("rejects bearer/JWT-like tokens", () => {
    const r = checkNoPii({
      title: "hi",
      body: "Use eyJabcdefghijklmnopqrst.uvwxyz1234.abcdef7890 to auth",
      url: null,
    });
    expect(r.ok).toBe(false);
  });
});

describe("session notification matrix", () => {
  it("maps host ops to host_updates", () => {
    expect(categoryForSessionType("host_new_join")).toBe("host_updates");
    expect(categoryForSessionType("host_payment_received")).toBe("host_updates");
  });
  it("maps lifecycle types to sessions", () => {
    expect(categoryForSessionType("session_created")).toBe("sessions");
    expect(categoryForSessionType("session_reminder_1h")).toBe("sessions");
    expect(categoryForSessionType("session_cancelled")).toBe("sessions");
  });
  it("maps chat and mentions correctly", () => {
    expect(categoryForSessionType("session_chat_message")).toBe("messages");
    expect(categoryForSessionType("session_chat_mention")).toBe("mentions");
  });
  it("falls back to sessions for unknown types", () => {
    expect(categoryForSessionType("something_new")).toBe("sessions");
  });
});
