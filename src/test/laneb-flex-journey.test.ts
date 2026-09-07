/**
 * LANE B — Flex journey state machine: full participant path + edge cases.
 */
import { describe, it, expect } from "vitest";
import {
  flexNext,
  flexAvailable,
  FLEX_DOMINANT_ACTION,
  isFlexSport,
  type FlexStage,
} from "@/lib/flex-journey";

function walk(stages: FlexStage[], events: Parameters<typeof flexNext>[1][]): FlexStage {
  let s: FlexStage = stages[0];
  for (const e of events) {
    const n = flexNext(s, e);
    if (!n) throw new Error(`illegal ${e} in ${s}`);
    s = n;
  }
  return s;
}

describe("flex happy path", () => {
  it("walks discover → dashboard → standings → archived", () => {
    const end = walk(
      ["discover"],
      [
        "next",
        "next",
        "next",
        "next",
        "next",
        "next",
        "next",
        "eligible",
        "capacity_available",
        "fee_free",
        "placed_in_division",
        "next",
        "challenge_opponent",
        "challenge_opponent",
        "proposed_time",
        "opponent_accepted",
        "match_played",
        "result_reported",
        "opponent_confirmed",
        "season_completed",
        "archive",
      ],
    );
    expect(end).toBe("archived");
  });
  it("paid entry passes through payment confirmation", () => {
    const s = walk(
      ["discover"],
      [
        "next",
        "next",
        "next",
        "next",
        "next",
        "next",
        "next",
        "eligible",
        "capacity_available",
        "fee_accepted",
        "payment_confirmed",
      ],
    );
    expect(s).toBe("confirmed");
  });
});

describe("flex edge cases never dead-end", () => {
  it("payment failure/expiry returns to fee review, never forward", () => {
    expect(flexNext("join_pending_payment", "payment_failed")).toBe("fee_review");
    expect(flexNext("join_pending_payment", "payment_expired")).toBe("fee_review");
    expect(flexNext("join_pending_payment", "entry_cancelled")).toBe("fee_review");
  });
  it("opponent unavailable loops back to the opponent list", () => {
    expect(flexNext("proposing", "opponent_unavailable")).toBe("opponents");
    expect(flexNext("rescheduling", "opponent_unavailable")).toBe("opponents");
  });
  it("reschedule request → accepted returns to scheduled", () => {
    expect(flexNext("scheduled", "request_reschedule")).toBe("rescheduling");
    expect(flexNext("rescheduling", "reschedule_accepted")).toBe("scheduled");
  });
  it("deadline/expiry retire the match attempt back to opponents", () => {
    expect(flexNext("scheduled", "deadline_passed")).toBe("opponents");
    expect(flexNext("scheduled", "match_expired")).toBe("opponents");
  });
  it("duplicate result is absorbed without double counting", () => {
    expect(flexNext("reported_awaiting_confirm", "duplicate_result")).toBe(
      "reported_awaiting_confirm",
    );
  });
  it("disagreement opens the dispute path; resolution lands on standings", () => {
    expect(flexNext("reported_awaiting_confirm", "results_disagree")).toBe("disputed");
    expect(flexNext("reported_awaiting_confirm", "result_disputed")).toBe("disputed");
    expect(flexNext("disputed", "dispute_resolved")).toBe("standings");
  });
  it("no-show flows to report; walkover awards land on standings", () => {
    expect(flexNext("scheduled", "opponent_no_show")).toBe("played_unreported");
    expect(flexNext("reported_awaiting_confirm", "walkover_awarded")).toBe("standings");
    expect(flexNext("disputed", "walkover_awarded")).toBe("standings");
  });
  it("incomplete seasons still close honestly to completed", () => {
    expect(flexNext("standings", "season_incomplete")).toBe("completed");
    expect(flexNext("dashboard", "season_incomplete")).toBe("completed");
  });
  it("ineligible returns to level choice; full capacity returns to season choice", () => {
    expect(flexNext("eligibility", "ineligible")).toBe("pick_level");
    expect(flexNext("capacity_check", "capacity_full")).toBe("pick_season");
  });
});

describe("flex screen discipline + sports", () => {
  it("every stage names one dominant action", () => {
    const stages = Object.keys(FLEX_DOMINANT_ACTION) as FlexStage[];
    expect(stages.length).toBeGreaterThan(20);
    for (const s of stages) expect(FLEX_DOMINANT_ACTION[s].length).toBeGreaterThan(0);
  });
  it("supports padel, pickleball, tennis, badminton", () => {
    for (const s of ["padel", "pickleball", "tennis", "badminton"])
      expect(isFlexSport(s)).toBe(true);
    expect(isFlexSport("chess")).toBe(false);
  });
  it("illegal events return null (fail-closed)", () => {
    expect(flexNext("discover", "opponent_confirmed")).toBeNull();
    expect(flexAvailable("discover")).toEqual(["next"]);
  });
});
