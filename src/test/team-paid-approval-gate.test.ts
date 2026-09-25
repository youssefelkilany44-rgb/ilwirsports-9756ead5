import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

it("organizer approval cannot turn a pending paid team into a confirmed team", () => {
  const source = readFileSync("src/lib/leagues.functions.ts", "utf8");
  const approval = source.slice(
    source.indexOf("export const approveRegistration"),
    source.indexOf("export const rejectRegistration"),
  );
  expect(approval).toContain("season.entry_fee_cents > 0 || team.amount_cents > 0");
  expect(approval.indexOf("season.entry_fee_cents > 0")).toBeLessThan(
    approval.indexOf('.update({ status: "confirmed"'),
  );
  expect(approval).toContain('.eq("status", "pending_payment")');
  const ui = readFileSync("src/routes/leagues.$leagueId.console.tsx", "utf8");
  expect(ui).toContain("t.amount_cents > 0 ? (");
  expect(ui).toContain("Awaiting verified payment");
});
