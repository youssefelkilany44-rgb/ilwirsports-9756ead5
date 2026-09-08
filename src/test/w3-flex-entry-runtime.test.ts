/**
 * WORKER B (W3) — flex entry runtime: state derivation, authoritative fee,
 * join hardening, counter/reschedule + exception mapping.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  authoritativeFlexFee,
  deriveFlexEntryState,
  flexStageForMatch,
  type FlexEntryInput,
} from "@/lib/flex-entry-runtime";
import { FLEX_DOMINANT_ACTION, flexAvailable } from "@/lib/flex-journey";

const SEASON = {
  id: "s1",
  status: "open",
  entry_fee_cents: 5000,
  currency: "MYR",
  max_teams: 2,
};

function input(over: Partial<FlexEntryInput> = {}): FlexEntryInput {
  return {
    season: { ...SEASON },
    playerCount: 0,
    myPlayer: null,
    hasPendingOrder: false,
    myMatches: [],
    ...over,
  };
}

describe("authoritativeFlexFee — server cents, no invented discounts", () => {
  it("quotes exactly entry_fee_cents with an explicit currency", () => {
    expect(authoritativeFlexFee({ ...SEASON })).toEqual({
      fee_cents: 5000,
      currency: "MYR",
      free: false,
    });
  });
  it("zero is free, lowercase currency normalizes", () => {
    expect(
      authoritativeFlexFee({ ...SEASON, entry_fee_cents: 0, currency: "myr" }),
    ).toEqual({ fee_cents: 0, currency: "MYR", free: true });
  });
  it("refuses unrepresentable fees fail-closed (never quoted as free)", () => {
    expect(() => authoritativeFlexFee({ ...SEASON, entry_fee_cents: -1 })).toThrow(
      "fee_unrepresentable",
    );
    expect(() => authoritativeFlexFee({ ...SEASON, entry_fee_cents: 19.99 })).toThrow(
      "fee_unrepresentable",
    );
    expect(() => authoritativeFlexFee({ ...SEASON, entry_fee_cents: NaN })).toThrow(
      "fee_unrepresentable",
    );
  });
});

describe("deriveFlexEntryState — one stage from real tables", () => {
  it("unknown/draft season → discover", () => {
    expect(deriveFlexEntryState(input({ season: null })).stage).toBe("discover");
    expect(
      deriveFlexEntryState(input({ season: { ...SEASON, status: "draft" } })).stage,
    ).toBe("discover");
  });
  it("completed season → completed", () => {
    const st = deriveFlexEntryState(input({ season: { ...SEASON, status: "completed" } }));
    expect(st.stage).toBe("completed");
    expect(st.eligible).toBe(false);
  });
  it("full season with no row → capacity_check, ineligible", () => {
    const st = deriveFlexEntryState(input({ playerCount: 2 }));
    expect(st.stage).toBe("capacity_check");
    expect(st.full).toBe(true);
    expect(st.eligible).toBe(false);
  });
  it("paid season, space, no pending order → fee_review", () => {
    const st = deriveFlexEntryState(input({ playerCount: 1 }));
    expect(st.stage).toBe("fee_review");
    expect(st.eligible).toBe(true);
    expect(st.free).toBe(false);
  });
  it("paid season with a pending order → join_pending_payment", () => {
    const st = deriveFlexEntryState(input({ playerCount: 1, hasPendingOrder: true }));
    expect(st.stage).toBe("join_pending_payment");
  });
  it("free season with space → fee_review marked free", () => {
    const st = deriveFlexEntryState(
      input({ season: { ...SEASON, entry_fee_cents: 0 }, playerCount: 0 }),
    );
    expect(st.stage).toBe("fee_review");
    expect(st.free).toBe(true);
  });
  it("row without division → confirmed (placement pending)", () => {
    const st = deriveFlexEntryState(
      input({ myPlayer: { id: "p1", division_id: null, status: "active" } }),
    );
    expect(st.stage).toBe("confirmed");
  });
  it("placed with no matches → dashboard", () => {
    const st = deriveFlexEntryState(
      input({ myPlayer: { id: "p1", division_id: "d1", status: "active" } }),
    );
    expect(st.stage).toBe("dashboard");
  });
  it("withdrawn rows re-enter the capacity/fee path, never the dashboard", () => {
    const st = deriveFlexEntryState(
      input({ myPlayer: { id: "p1", division_id: "d1", status: "withdrawn" } }),
    );
    expect(st.stage).toBe("fee_review");
  });
  it.each([
    ["proposed", "proposing"],
    ["accepted", "scheduled"],
    ["attended", "played_unreported"],
    ["reported", "reported_awaiting_confirm"],
    ["disputed", "disputed"],
    ["confirmed", "standings"],
    ["void", "opponents"],
  ] as const)("match %s → %s", (status, stage) => {
    expect(flexStageForMatch(status)).toBe(stage);
    const st = deriveFlexEntryState(
      input({
        myPlayer: { id: "p1", division_id: "d1", status: "active" },
        myMatches: [{ id: "m1", status, mine: true }],
      }),
    );
    expect(st.stage).toBe(stage);
  });
  it("every derived stage offers legal events + the dominant action", () => {
    const stages = new Set<string>();
    const cases: FlexEntryInput[] = [
      input({ season: null }),
      input({ season: { ...SEASON, status: "completed" } }),
      input({ playerCount: 2 }),
      input({ playerCount: 1 }),
      input({ playerCount: 1, hasPendingOrder: true }),
      input({ myPlayer: { id: "p1", division_id: null, status: "active" } }),
      input({ myPlayer: { id: "p1", division_id: "d1", status: "active" } }),
    ];
    for (const c of cases) {
      const st = deriveFlexEntryState(c);
      stages.add(st.stage);
      expect(st.events).toEqual(flexAvailable(st.stage));
      expect(st.dominant).toBe(FLEX_DOMINANT_ACTION[st.stage]);
    }
    // The derivation exercises the whole funnel, not one stage.
    expect(stages.size).toBeGreaterThanOrEqual(6);
  });
});

describe("join hardening + exception mapping (structural ratchets)", () => {
  const fns = readFileSync("src/lib/flex-leagues.functions.ts", "utf8");
  const joinBody = fns.slice(fns.indexOf("export const joinFlexDivision"));
  it("join checks season state before anything else", () => {
    expect(joinBody).toMatch(/season_not_open/);
  });
  it("join checks capacity before fee/row (reserve → fee → pay)", () => {
    // The head-count query (capacity) runs before the row insert (reserve).
    expect(joinBody).toMatch(/season_full/);
    expect(joinBody.indexOf("head: true")).toBeLessThan(joinBody.indexOf(".insert({"));
  });
  it("join refuses card payment with directions to the real checkout", () => {
    expect(joinBody).toMatch(/FLEX_HITPAY_USE_CHECKOUT_MESSAGE/);
    expect(joinBody).toMatch(/startFlexEntryCheckout/);
  });
  it("duitnow_receipt organizer flow is preserved (not closed)", () => {
    expect(joinBody).toMatch(/duitnow_receipt/);
    expect(joinBody).not.toMatch(/MANUAL_RAIL_CLOSED/);
  });
  const rt = readFileSync("src/lib/flex-entry-runtime.functions.ts", "utf8");
  it("counter/reschedule re-opens agreement on existing columns only", () => {
    expect(rt).toMatch(/scheduled_at/);
    expect(rt).toMatch(/match_locked/);
    expect(rt).not.toMatch(/ADD COLUMN|ALTER TABLE/);
  });
  it("walkover awards with EMPTY sets — game scores are never fabricated", () => {
    expect(rt).toMatch(/sets: \[\]/);
  });
  it("confirmed matches refuse voiding (standings already applied)", () => {
    expect(rt).toMatch(/match_confirmed/);
  });
  it("duplicates absorb without a write", () => {
    expect(rt).toMatch(/absorbed/);
  });
  it("no nondeterminism in the new flex runtime", () => {
    for (const f of [
      "src/lib/flex-entry-runtime.ts",
      "src/lib/flex-entry-runtime.functions.ts",
    ]) {
      expect(readFileSync(f, "utf8")).not.toMatch(/Math\.random/);
    }
  });
});
