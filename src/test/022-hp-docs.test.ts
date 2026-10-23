/**
 * 022 / lane HP / T110 + T111 + T113 — the HitPay documents must agree with the code.
 *
 * The runbook cited `membership-billing.functions.ts:503` for "memberships charge
 * card only" and `entry-checkout.server.ts:146` for "every enabled method". Both
 * were wrong: 503 is an unrelated switch_required branch, and 146 is a comment
 * explaining that the parameter is deliberately ABSENT. A citation that does not
 * resolve is worse than no citation — the owner trusts the line number.
 *
 * Three docs also described the same procedure with no owner, so T110 made the
 * runbook canonical and the others entry points.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const RUNBOOK = "specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md";
const CHECKLIST = "docs/hitpay-live-checklist.md";
const LEDGER = "OWNER_REQUEST_LEDGER.md";
const FLIP_PROMPT = "specs/022-launch-exit-control-and-growth/HITPAY_FLIP_PROMPT.md";

const runbook = readFileSync(RUNBOOK, "utf8");
const checklist = readFileSync(CHECKLIST, "utf8");
const ledger = readFileSync(LEDGER, "utf8");

function line(file: string, n: number): string {
  return readFileSync(file, "utf8").split("\n")[n - 1] ?? "";
}

describe("citations resolve to the code they claim", () => {
  it("membership-billing.functions.ts:704 is the card-only line", () => {
    expect(runbook).toContain("membership-billing.functions.ts:704");
    expect(line("src/lib/membership-billing.functions.ts", 704)).toMatch(/payment_methods:\s*\["card"\]/);
  });

  it("entry-checkout.server.ts:151 is the deliberate absence of payment_methods", () => {
    expect(runbook).toContain("entry-checkout.server.ts:151");
    expect(line("src/lib/entry-checkout.server.ts", 151)).toMatch(/Deliberately no .*payment_methods/);
  });

  it("the old, wrong line numbers are gone", () => {
    expect(runbook).not.toContain("membership-billing.functions.ts:503");
    expect(runbook).not.toContain("entry-checkout.server.ts:146");
  });
});

describe("one canonical document", () => {
  it("the runbook declares itself canonical", () => {
    expect(runbook).toContain("CANONICAL DOCUMENT");
  });

  it("the other two pages say they are not", () => {
    for (const p of ["docs/HITPAY_GO_LIVE.md", "docs/ai/HITPAY_PRODUCTION_CUTOVER.md"]) {
      const doc = readFileSync(p, "utf8");
      expect(doc, `${p} must point at the runbook`).toContain("Not canonical");
      expect(doc).toContain("HITPAY_LIVE_FLIP_RUNBOOK.md");
    }
  });

  it("the checklist defers to the runbook", () => {
    expect(checklist).toContain("HITPAY_LIVE_FLIP_RUNBOOK.md");
    expect(checklist).toContain("the runbook wins");
  });
});

describe("the owner checklist is complete and honest", () => {
  it("exists", () => {
    expect(existsSync(CHECKLIST)).toBe(true);
  });

  it("carries all six gates", () => {
    for (const gate of ["G1", "G2", "G3", "G4", "G5", "G6"]) expect(checklist).toContain(`| ${gate} |`);
  });

  it("states the current mode and that no agent flips it", () => {
    expect(checklist).toMatch(/Current mode:\s*SANDBOX/i);
    expect(checklist).toContain("no agent may flip the mode");
  });

  it("keeps the mode value lowercase", () => {
    expect(checklist).toContain("HITPAY_MODE=live");
    expect(checklist).toContain("lowercase");
  });

  it("never contains a secret value, only names", () => {
    expect(checklist).not.toMatch(/sk_(?:live|test)_|whsec_/);
    expect(checklist).toMatch(/HITPAY_LIVE_API_KEY/);
  });

  it("has a rollback and a 'not verified' section", () => {
    expect(checklist).toContain("Part D — rollback");
    expect(checklist).toContain("What is NOT verified in this document");
  });
});

describe("the ledger says HITPAY_LIVE_*, not WIP", () => {
  it("carries the live status token", () => {
    expect(ledger).toMatch(/HITPAY_LIVE_\*/);
    expect(ledger).not.toMatch(/\| F1 \| No errors on a real order \| WIP `HITPAY`/);
  });
});

describe("the one-time flip prompt stays current", () => {
  it("reads the checklist before acting", () => {
    const prompt = readFileSync(FLIP_PROMPT, "utf8");
    expect(prompt).toContain("docs/hitpay-live-checklist.md");
  });

  it("is still gated on Phase D exit", () => {
    expect(readFileSync(FLIP_PROMPT, "utf8")).toMatch(/only when the latest Phase D report shows EXIT met/i);
  });
});
