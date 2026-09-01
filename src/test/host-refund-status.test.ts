import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("FR-E72 — Host manual refund status update error capture", () => {
  const src = readFileSync(resolve(process.cwd(), "src/lib/host-ops.functions.ts"), "utf8");

  it("captures update error into upErr and throws when participant_payments update fails", () => {
    expect(src).toMatch(/const \{ error: upErr \} = await supabase\s+\.from\("participant_payments"\)\s+\.update/);
    expect(src).toContain("if (upErr) throw new Error(upErr.message);");
  });

  it("orders payment_refund_events before participant_payments update and throws on either failure", () => {
    const fnStart = src.indexOf("export const issueManualRefund");
    expect(fnStart).toBeGreaterThan(-1);
    const fnBody = src.slice(fnStart, src.indexOf("export const", fnStart + 1));

    const eventInsertIdx = fnBody.indexOf('.from("payment_refund_events").insert');
    const evErrCheckIdx = fnBody.indexOf("if (evErr) throw new Error(evErr.message);");
    const payUpdateIdx = fnBody.indexOf('.from("participant_payments")\n      .update');
    const upErrCheckIdx = fnBody.indexOf("if (upErr) throw new Error(upErr.message);");

    expect(eventInsertIdx).toBeGreaterThan(-1);
    expect(evErrCheckIdx).toBeGreaterThan(eventInsertIdx);
    expect(payUpdateIdx).toBeGreaterThan(evErrCheckIdx);
    expect(upErrCheckIdx).toBeGreaterThan(payUpdateIdx);
  });
});
