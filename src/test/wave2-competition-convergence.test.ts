/**
 * WORKER B (wave 2 competition/membership convergence) — focused proofs.
 *
 * 1. Deterministic advancement wiring: updateMatchScore derives the winner
 *    through the pure knockoutWinner guard (fail-closed on empty slots and
 *    invalid scores); dispute resolution refuses a knockout draw.
 * 2. Membership return-path amount check: mismatch refuses, absent does not
 *    brick checkout.
 * 3. Wizard: every visible field has a why-line; defaults are fee-0 only and
 *    never satisfy review on their own.
 * 4. Lifecycle history draft: exists OUTSIDE supabase/migrations/ (never
 *    auto-applied, never scanned by verify-owner-apply-sql) and reuses the
 *    existing billing-events table with a lifecycle: namespace.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { knockoutWinner, type BracketMatch } from "@/lib/tournament-bracket";
import { verifyMembershipReturnAmount } from "@/lib/membership-billing.functions";
import {
  COMPETITION_KINDS,
  FIELD_WHY,
  KIND_DEFAULTS,
  defaultDraftFor,
  reviewReady,
  visibleFieldsFor,
} from "@/lib/competition-wizard";

const match = (over: Partial<BracketMatch> = {}): BracketMatch => ({
  id: "r1-m1",
  round: 1,
  position: 0,
  home_id: "home-team",
  away_id: "away-team",
  bye: false,
  ...over,
});

describe("wave2 deterministic advancement guard", () => {
  it("advances the present team of a single-sided bye slot", () => {
    expect(
      knockoutWinner(match({ home_id: "a", away_id: null, bye: true }), {
        match_id: "r1-m1",
        home_score: 0,
        away_score: 0,
      }),
    ).toBe("a");
    expect(
      knockoutWinner(match({ home_id: null, away_id: "b", bye: true }), {
        match_id: "r1-m1",
        home_score: 0,
        away_score: 1,
      }),
    ).toBe("b");
  });

  it("refuses an empty slot (both teams missing) even with a decisive score", () => {
    expect(
      knockoutWinner(match({ home_id: null, away_id: null, bye: false }), {
        match_id: "r1-m1",
        home_score: 3,
        away_score: 0,
      }),
    ).toBeNull();
  });

  it("refuses a result carried over from another match", () => {
    expect(
      knockoutWinner(match(), { match_id: "r1-m2", home_score: 3, away_score: 0 }),
    ).toBeNull();
  });

  it("tournament-bracket stays free of nondeterministic inputs", () => {
    const src = readFileSync("src/lib/tournament-bracket.ts", "utf8");
    // The doc comment NAMES the ban ("no Math.random, no Date.now") — strip
    // comments before asserting so the pin guards code, not prose.
    const code = src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\s)\/\/.*$/gm, "$1");
    expect(code).not.toContain("Math.random(");
    expect(code).not.toContain("Date.now(");
    expect(code).not.toContain("crypto.randomUUID(");
  });

  it("updateMatchScore derives the winner through knockoutWinner (fail-closed)", () => {
    const src = readFileSync("src/lib/tournaments.functions.ts", "utf8");
    expect(src).toContain('from "@/lib/tournament-bracket"');
    expect(src).toContain("knockoutWinner(");
    expect(src).toContain("Cannot complete: no decisive winner");
    // Pinned progression shape (T003-013) must survive the rewiring.
    expect(src).toMatch(/home_team_id:\s*winnerTeamId/);
    expect(src).toMatch(/away_team_id:\s*winnerTeamId/);
  });

  it("dispute resolution refuses a knockout draw like the score path does", () => {
    const src = readFileSync("src/lib/tournaments.functions.ts", "utf8");
    const hits = src.split("Knockout matches cannot end in a tie").length - 1;
    expect(hits).toBeGreaterThanOrEqual(2);
  });
});

describe("wave2 membership return amount check", () => {
  const intent = { amount_cents: 2900, currency: "MYR" };

  it("matches a readable provider total", () => {
    expect(
      verifyMembershipReturnAmount({ total_charge: "29.00", currency: "MYR" }, intent),
    ).toEqual({ state: "match", amountCents: 2900, currency: "MYR" });
  });

  it("refuses on amount mismatch (fail closed)", () => {
    const v = verifyMembershipReturnAmount({ total_charge: "12.00", currency: "MYR" }, intent);
    expect(v.state).toBe("mismatch");
  });

  it("refuses on currency mismatch (fail closed)", () => {
    const v = verifyMembershipReturnAmount({ total_charge: "29.00", currency: "SGD" }, intent);
    expect(v.state).toBe("mismatch");
  });

  it("does NOT refuse when the provider omits the amount (absent, audited)", () => {
    expect(verifyMembershipReturnAmount({ status: "active" }, intent).state).toBe("absent");
    expect(verifyMembershipReturnAmount(null, intent).state).toBe("absent");
  });

  it("never guesses the unit of a bare JSON number", () => {
    expect(
      verifyMembershipReturnAmount({ total_charge: 2900, currency: "MYR" }, intent).state,
    ).toBe("absent");
  });

  it("is absent when the intent carries no comparable total", () => {
    expect(
      verifyMembershipReturnAmount({ total_charge: "29.00", currency: "MYR" }, {
        amount_cents: 0,
        currency: "MYR",
      }).state,
    ).toBe("absent");
  });

  it("the return path refuses mismatch before the membership RPC runs", () => {
    const src = readFileSync("src/lib/membership-billing.functions.ts", "utf8");
    expect(src).toContain("verifyMembershipReturnAmount(billing,");
    expect(src).toContain("Membership checkout amount mismatch");
    expect(src).toContain("amount_check");
  });
});

describe("wave2 wizard why/defaults", () => {
  it("every visible field of every kind has a why-line", () => {
    for (const kind of COMPETITION_KINDS) {
      for (const f of visibleFieldsFor(kind)) {
        expect(
          FIELD_WHY[f],
          `${kind}.${f} has no why-line`,
        ).toMatch(/.{10,}/);
      }
    }
  });

  it("defaults are fee-0 only — money never appears by surprise", () => {
    for (const kind of COMPETITION_KINDS) {
      expect(KIND_DEFAULTS[kind].entry_fee_cents).toBe(0);
      expect(Object.keys(KIND_DEFAULTS[kind]).filter((k) => k !== "entry_fee_cents")).toEqual([]);
    }
  });

  it("defaults never satisfy review on their own", () => {
    for (const kind of COMPETITION_KINDS) {
      expect(reviewReady(kind, defaultDraftFor(kind)).ok).toBe(false);
    }
  });

  it("explicit values win over defaults", () => {
    expect(defaultDraftFor("team", { entry_fee_cents: 50 }).entry_fee_cents).toBe(50);
  });

  it("the route seeds defaults on kind pick and renders why-lines", () => {
    const src = readFileSync("src/routes/admin.competitions.new.tsx", "utf8");
    expect(src).toContain("defaultDraftFor(k, d)");
    expect(src).toContain("FIELD_WHY");
  });
});

describe("wave2 lifecycle history draft (owner-gated, not applied)", () => {
  const draft = "supabase/drafts/20260909_membership_lifecycle_history.DRAFT.sql";

  it("lives outside supabase/migrations so no gate or applier can pick it up", () => {
    expect(existsSync(draft)).toBe(true);
    expect(existsSync(`supabase/migrations/${draft.split("/").pop()}`)).toBe(false);
  });

  it("reuses membership_billing_events with a lifecycle: namespace (no new table)", () => {
    const sql = readFileSync(draft, "utf8");
    expect(sql).not.toContain("CREATE TABLE");
    expect(sql).toContain("record_membership_lifecycle_event");
    expect(sql).toContain("membership_billing_events");
    expect(sql).toContain("lifecycle:");
    expect(sql).toContain("REVOKE EXECUTE");
    expect(sql).toContain("TO service_role");
    expect(sql).toContain("ROLLBACK");
  });
});
