/**
 * Wave-3 root fixes — structural ratchets for the P1 batch:
 *  1. ReceiptStatusIndicator must render a retryable error state on fetch
 *     failure (was: infinite "Checking payment status…").
 *  2. ChatModerationModal must trap Tab focus and restore the opener.
 *  3. __root must wrap the app in MotionConfig reducedMotion="user" so the
 *     150+ framer-motion call sites that don't check the OS preference
 *     honour it.
 *  4. The tournament detail route must not keep the dead inline
 *     handleRegister (paid checkout route is canonical).
 *  5. Realtime notification failures are telemetry-deduped per (uid,reason)
 *     so a flapping socket cannot mint unbounded error rows.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("ReceiptStatusIndicator error state", () => {
  const src = readFileSync("src/components/ReceiptStatusIndicator.tsx", "utf8");
  it("uses isError from the query", () => {
    expect(src).toMatch(/isError/);
  });
  it("renders a retry control that invalidates the same query key", () => {
    expect(src).toMatch(/Retry/);
    expect(src).toMatch(/invalidateQueries/);
    expect(src).toMatch(/order-receipt-status/);
  });
  it("reassures the customer the order is safe on status-check failure", () => {
    expect(src).toMatch(/order is safe/i);
  });
});

describe("ChatModerationModal focus handling", () => {
  const src = readFileSync(
    "src/components/clubs/chat/ChatModerationModal.tsx",
    "utf8",
  );
  it("traps Tab inside the dialog", () => {
    expect(src).toMatch(/e\.key !== "Tab"/);
    expect(src).toMatch(/preventDefault/);
  });
  it("restores focus to the opener on close", () => {
    expect(src).toMatch(/document\.activeElement as HTMLElement \| null/);
    expect(src).toMatch(/opener\?\.focus\?\.\(\)/);
  });
});

describe("root-level reduced motion", () => {
  const src = readFileSync("src/routes/__root.tsx", "utf8");
  it("wraps the app in MotionConfig reducedMotion=user", () => {
    expect(src).toMatch(/<MotionConfig reducedMotion="user">/);
    expect(src).toMatch(/<\/MotionConfig>/);
    expect(src).toMatch(/import \{ MotionConfig \} from "framer-motion"/);
  });
});

describe("tournament route has one registration system", () => {
  const src = readFileSync(
    "src/routes/tournaments.$tournamentId.tsx",
    "utf8",
  );
  it("no dead inline handleRegister remains", () => {
    expect(src).not.toMatch(/handleRegister/);
    expect(src).not.toMatch(/registerTeam/);
  });
  it("the canonical paid registration link stays", () => {
    expect(src).toMatch(/\/tournaments\/\$tournamentId\/register/);
  });
});

describe("realtime failure telemetry is bounded", () => {
  const src = readFileSync(
    "src/hooks/use-realtime-notifications.ts",
    "utf8",
  );
  it("reports at most once per (uid, reason) per session", () => {
    expect(src).toMatch(/reportedFailureKeysRef/);
    expect(src).toMatch(/reportedFailureKeysRef\.current\.has\(reportKey\)/);
  });
  it("still surfaces the offline toast after consecutive failures", () => {
    expect(src).toMatch(/OFFLINE_THRESHOLD/);
    expect(src).toMatch(/Notifications offline/);
  });
});

describe("guest receipt load failure offers a retry", () => {
  const src = readFileSync("src/routes/checkout.success.tsx", "utf8");
  it("renders a retry when the guest order fetch failed", () => {
    expect(src).toMatch(/guestOrder\.isError &&/);
    expect(src).toMatch(/Retry loading receipt/);
    expect(src).toMatch(/guest-order/);
  });
});
