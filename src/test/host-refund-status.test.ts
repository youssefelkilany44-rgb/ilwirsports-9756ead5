import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("FR-E72 — Host manual refund status update error capture", () => {
  const src = readFileSync(resolve(process.cwd(), "src/lib/host-ops.functions.ts"), "utf8");

  it("captures update error into upErr and throws when participant_payments update fails", () => {
    expect(src).toMatch(/const \{ error: upErr \} = await supabase\s+\.from\("participant_payments"\)\s+\.update/);
    expect(src).toContain("if (upErr) throw new Error(upErr.message);");
  });

  it("orders the refund ledger row before the participant_payments update, and passes requireLedger so a refused write still throws", () => {
    const fnStart = src.indexOf("export const issueManualRefund");
    expect(fnStart).toBeGreaterThan(-1);
    const fnBody = src.slice(fnStart, src.indexOf("export const", fnStart + 1));

    // The ledger write is the RPC wrapper. requireLedger makes a refused legacy
    // insert throw before the status moves, as the direct insert always did.
    // The throw itself is unit-tested in phase-c-payment-rpc-wrapper.test.ts.
    const ledgerIdx = fnBody.indexOf("await recordRefundLedgerRow(supabase, {");
    const requireIdx = fnBody.indexOf("{ requireLedger: true }");
    const payUpdateIdx = fnBody.indexOf('.from("participant_payments")\n      .update');
    const upErrCheckIdx = fnBody.indexOf("if (upErr) throw new Error(upErr.message);");

    expect(src).toContain('import { recordRefundLedgerRow } from "@/lib/payment-rpc";');
    expect(ledgerIdx).toBeGreaterThan(-1);
    expect(requireIdx).toBeGreaterThan(ledgerIdx);
    expect(payUpdateIdx).toBeGreaterThan(requireIdx);
    expect(upErrCheckIdx).toBeGreaterThan(payUpdateIdx);
  });
});
