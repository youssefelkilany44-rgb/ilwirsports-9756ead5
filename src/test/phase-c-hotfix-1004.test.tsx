/**
 * Phase C hotfix 2026-10-04 — the five issues Lovable's scanner raised after
 * publish, each pinned so a regression fails CI.
 *
 *  1. Flex: side A had no way to reach the code-entry (verify) screen.
 *  2. MVP vote roll read attendance_proofs with the CALLER's client (RLS =
 *     own rows only) → every voter saw nobody; host-marked / pre-proof
 *     attendees were dropped.
 *  4. Paid boost could take up to 5 min to appear on the profile.
 *  5. A legacy (pre-kit-printing) bag line made the quote fail with the
 *     generic message: the line code was lost in the server-fn fallback
 *     envelope, so the per-line fix/remove UI never showed.
 *  +  Lovable bot repeatedly strips the preview-auth A-B-A guard.
 */
import { describe, expect, it, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { mvpVoteRoll, acceptedAttendanceUserIds } from "@/lib/sessions/attendance-verification";
import { unwrapQuoteResult, parseQuoteLineIssues } from "@/hooks/useCommerceQuote";
import {
  markBoostPending,
  isBoostPending,
  clearBoostPending,
  BOOST_PENDING_WINDOW_MS,
} from "@/components/store/BoostBanner";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("1. Flex side A can reach the code-entry screen", () => {
  const PAGE = read("src/routes/flexmatch.$leagueId.$matchId.tsx");
  it("renders an 'Enter opponent's code' link to /match/$matchId/verify for side A", () => {
    expect(PAGE).toContain('data-testid="flex-enter-code"');
    expect(PAGE).toContain('to="/match/$matchId/verify"');
    expect(PAGE).toMatch(/match\.status === "accepted" && mySide === "a" && !match\.side_a_scanned_at/);
  });
  it("side B still shows the rotating code", () => {
    expect(PAGE).toMatch(/match\.status === "accepted" && mySide === "b" && \(\s*<RotatingCodeGate/);
  });
});

describe("2. MVP vote roll", () => {
  const proofs = [
    { user_id: "acc", decision: "accept", created_at: "2026-10-04T10:00:00Z" },
    { user_id: "rev", decision: "review", created_at: "2026-10-04T10:00:00Z" },
    { user_id: "rejAttended", decision: "reject", created_at: "2026-10-04T10:00:00Z" },
  ];
  const parts = [
    { user_id: "acc", status: "attended" },
    { user_id: "hostMarked", status: "attended" }, // no proof: host override
    { user_id: "legacy", status: "attended" }, // checked in before proofs existed
    { user_id: "rejAttended", status: "attended" }, // proof says reject → excluded
    { user_id: "joinedOnly", status: "joined" },
    { user_id: "rev", status: "joined" },
  ];
  it("includes accepted, host-marked and pre-proof attendees; excludes review/reject/no-show", () => {
    const roll = mvpVoteRoll(proofs, parts);
    expect([...roll].sort()).toEqual(["acc", "hostMarked", "legacy"]);
  });
  it("XP credit stays accepted-only (reward roll unchanged)", () => {
    expect([...acceptedAttendanceUserIds(proofs)]).toEqual(["acc"]);
  });
  it("wrap-up reads proofs + participants with the service client, not the caller's RLS view", () => {
    const SRC = read("src/lib/session-wrapup.functions.ts");
    const roll = SRC.slice(SRC.indexOf("async function loadVoteRoll"));
    expect(roll.slice(0, 900)).toContain('import("@/integrations/supabase/client.server")');
    expect(roll.slice(0, 900)).toContain('.from("session_participants")');
    expect(SRC).toContain("mvpVoteRoll(");
    const state = SRC.slice(SRC.indexOf("export const getMvpVoteState"));
    expect(state).toContain("await loadVoteRoll(data.session_id)");
    expect(state).not.toMatch(/loadAcceptedAttendance\(supabase,/);
  });
});

describe("4. Paid boost shows within seconds, not 5 minutes", () => {
  beforeEach(() => clearBoostPending());
  it("pending flag is bounded and clears", () => {
    const now = 1_000_000;
    markBoostPending(now);
    expect(isBoostPending(now + 1_000)).toBe(true);
    expect(isBoostPending(now + BOOST_PENDING_WINDOW_MS + 1)).toBe(false);
    markBoostPending(Date.now());
    clearBoostPending();
    expect(isBoostPending()).toBe(false);
  });
  it("shared boost query fast-polls while pending", () => {
    const SRC = read("src/components/store/BoostBanner.tsx");
    expect(SRC).toMatch(/!q\.state\.data && isBoostPending\(\) \? BOOST_ACTIVATION_POLL_MS : MY_ACTIVE_BOOST_POLL_MS/);
    expect(SRC).toContain("staleTime: pendingOnMount ? 0 : MY_ACTIVE_BOOST_POLL_MS");
    expect(SRC).toContain("markBoostPending()");
  });
});

describe("5. Legacy kit line gets the fix/remove action, not the generic error", () => {
  it("unwraps the server-fn fallback envelope into a real error", () => {
    const envelope = {
      fallback: true,
      error: "SERVER_FN_TRANSIENT_FAILURE",
      debugMessage: "QUOTE_LINE_NEEDS_CONFIGURATION:var-123",
    };
    let thrown: unknown = null;
    try {
      unwrapQuoteResult(envelope);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect(parseQuoteLineIssues(thrown)).toEqual([
      { code: "QUOTE_LINE_NEEDS_CONFIGURATION", variantId: "var-123" },
    ]);
  });
  it("passes a real quote through untouched", () => {
    const quote = { total_cents: 100, currency: "MYR" };
    expect(unwrapQuoteResult(quote)).toBe(quote);
  });
});

describe("Guard: Lovable bot must not strip the preview-auth A-B-A guard", () => {
  it("previewAuthStorage keeps the revision guard", () => {
    const SRC = read("src/integrations/supabase/previewAuthStorage.ts");
    expect(SRC).toContain("const revisions = new Map<string, number>()");
    expect(SRC).toContain("revision(key) !== startedAt");
    // The safe readLocal wrapper preserves the stronger ABA revision test even when storage access throws.
    expect(SRC).toMatch(/revision\(key\) === startedAt && (?:localStorage\.getItem|readLocal)\(key\) === value/);
  });
});
