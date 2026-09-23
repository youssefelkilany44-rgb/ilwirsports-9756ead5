/**
 * Spec 014 T-014-046 — guided quick actions + the AI truth boundary.
 *
 * The nine actions cut resolution time. The boundary is the part that matters:
 * **AI may never state payment, refund, order, delivery or membership state.**
 * That state renders only from an authoritative record, or the UI says it could
 * not read it — never a default.
 *
 * The negative control is modelled on a real defect in this repo: 004 S-Z28,
 * where a failed `getMyStreak` read became the literal string "free". A failed
 * read must never become a confident answer.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  SUPPORT_QUICK_ACTIONS,
  SUPPORT_ACTION_KEYS,
  authoritativeStateFrom,
  type SupportActionId,
} from "@/lib/support-quick-actions";
import { LOCALES, translate } from "@/lib/i18n";

const CHAT = readFileSync("src/components/support/SupportChat.tsx", "utf8");

describe("T-014-046: the nine quick actions", () => {
  it("exactly nine actions, and they are the nine the task names", () => {
    expect(SUPPORT_QUICK_ACTIONS).toHaveLength(9);
    expect(SUPPORT_QUICK_ACTIONS.map((a) => a.id)).toEqual([
      "order_status",
      "payment",
      "refund",
      "sizing",
      "delivery",
      "membership",
      "session",
      "account",
      "safety",
    ]);
  });

  it("every action has a stable i18n key", () => {
    for (const a of SUPPORT_QUICK_ACTIONS) {
      expect(a.labelKey).toBe(`store.support.action.${a.id}`);
    }
  });

  it("every action label is translated in ALL seven locales", () => {
    for (const locale of LOCALES) {
      for (const a of SUPPORT_QUICK_ACTIONS) {
        const s = translate(locale, a.labelKey);
        expect(s, `${locale}:${a.labelKey}`).not.toBe(a.labelKey);
        expect(s, `${locale}:${a.labelKey}`).not.toContain("⟦");
        expect(s.length, `${locale}:${a.labelKey}`).toBeGreaterThan(2);
      }
    }
  });

  it("the action key list is derived, not duplicated", () => {
    expect(SUPPORT_ACTION_KEYS).toEqual(SUPPORT_QUICK_ACTIONS.map((a) => a.labelKey));
  });

  it("quick actions are rendered by the chat", () => {
    expect(CHAT).toContain("SUPPORT_QUICK_ACTIONS");
  });
});

describe("T-014-046: the AI truth boundary", () => {
  const STATE_ACTIONS: SupportActionId[] = ["order_status", "payment", "refund", "delivery", "membership"];

  it("state-bearing actions are declared as requiring authoritative reads", () => {
    for (const id of STATE_ACTIONS) {
      const action = SUPPORT_QUICK_ACTIONS.find((a) => a.id === id)!;
      expect(action.requiresAuthoritativeState, `${id}`).toBe(true);
    }
  });

  it("advisory-only actions do NOT claim to read state", () => {
    for (const id of ["sizing", "account", "safety", "session"] as SupportActionId[]) {
      const action = SUPPORT_QUICK_ACTIONS.find((a) => a.id === id)!;
      expect(action.requiresAuthoritativeState, `${id}`).toBe(false);
    }
  });

  it("ACCEPTANCE: a real record renders its real value", () => {
    const out = authoritativeStateFrom("order_status", {
      loaded: true,
      value: "Paid — preparing to ship",
    });
    expect(out.kind).toBe("value");
    expect(out.text).toBe("Paid — preparing to ship");
  });

  it("NEGATIVE CONTROL (004 S-Z28 class): a FAILED read says so — never a default", () => {
    for (const id of STATE_ACTIONS) {
      const out = authoritativeStateFrom(id, { loaded: false, value: null });
      expect(out.kind, `${id}`).toBe("unavailable");
      // The exact defect: a failed read must never become a confident answer.
      for (const banned of ["free", "unpaid", "not refunded", "none", "no", "0"]) {
        expect(out.text.toLowerCase(), `${id} leaked "${banned}"`).not.toBe(banned);
      }
      expect(out.text).toMatch(/could not|couldn't|unable|try again/i);
    }
  });

  it("NEGATIVE CONTROL: a loaded record with a null value is also unavailable", () => {
    // "Loaded but empty" is not the same as "the answer is no".
    const out = authoritativeStateFrom("refund", { loaded: true, value: null });
    expect(out.kind).toBe("unavailable");
  });

  it("the AI may suggest an action but is never a source of state", () => {
    // The triage helper is advisory: it maps text to an action id and nothing
    // else. It must not return a state value.
    const src = readFileSync("src/lib/support-quick-actions.ts", "utf8");
    const triage = src.slice(src.indexOf("export function triageSupportText"));
    expect(triage).not.toMatch(/value:|status:|refunded|paid|amount/i);
  });
});
