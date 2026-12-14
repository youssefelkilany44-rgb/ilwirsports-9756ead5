import { describe, it, expect } from "vitest";
import {
  REJECTION_REASON_CODES,
  REJECTION_REASON_SENTENCE,
  rejectionCustomerSentence,
} from "@/lib/store/payment-rejection-reasons";

describe("payment rejection reasons", () => {
  it("gives every code a plain sentence", () => {
    for (const code of REJECTION_REASON_CODES) {
      expect(REJECTION_REASON_SENTENCE[code].length).toBeGreaterThan(10);
    }
  });

  it("shows the code's sentence on its own", () => {
    expect(rejectionCustomerSentence("amount_mismatch")).toBe(
      "The amount on your receipt does not match the order total.",
    );
  });

  it("appends the host's customer-facing line when there is one", () => {
    expect(rejectionCustomerSentence("receipt_unreadable", "  Please re-upload in daylight. ")).toBe(
      "We could not read the receipt you uploaded. Please re-upload in daylight.",
    );
  });

  it("never leaks an unknown code to the customer", () => {
    expect(rejectionCustomerSentence("internal_staff_only_reason")).toBeNull();
    expect(rejectionCustomerSentence(null)).toBeNull();
    expect(rejectionCustomerSentence(undefined, "   ")).toBeNull();
  });

  it("keeps a note-only rejection readable", () => {
    expect(rejectionCustomerSentence("nonsense", "Ask the host to recheck.")).toBe(
      "Ask the host to recheck.",
    );
  });
});
