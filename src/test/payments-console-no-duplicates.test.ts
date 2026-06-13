import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Regression test: the Payments Console route must declare
 * each component exactly once. Duplicate `PaymentRow` or `Group`
 * declarations previously caused the receipts table to render twice.
 */
describe("Payments Console route source", () => {
  const source = readFileSync(
    resolve(__dirname, "../routes/sessions_.$sessionId.payments.tsx"),
    "utf8",
  );

  function countDeclarations(name: string): number {
    const re = new RegExp(
      `(?:^|\\n)\\s*(?:export\\s+)?(?:function|const)\\s+${name}\\b`,
      "g",
    );
    return (source.match(re) ?? []).length;
  }

  it("declares PaymentRow exactly once", () => {
    expect(countDeclarations("PaymentRow")).toBe(1);
  });

  it("does not redeclare a leftover Group helper", () => {
    // `Group` was a leftover duplicate helper. It should not exist.
    expect(countDeclarations("Group")).toBe(0);
  });

  it("declares each top-level helper at most once", () => {
    const helpers = [
      "PaymentsConsole",
      "EmptyState",
      "StatusBadge",
      "RejectReasonSheet",
      "ReceiptPreviewModal",
      "AuditLogDrawer",
      "PaymentThreadSheet",
    ];
    for (const name of helpers) {
      expect(
        countDeclarations(name),
        `${name} should be declared exactly once`,
      ).toBe(1);
    }
  });
});
