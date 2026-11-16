import { describe, expect, it } from "vitest";
import { tickFor, type TickPayment } from "../lib/lineup/payment-tick";

const CLEAN_FLAGS = {
  amount_mismatch: false,
  looks_ai_generated: false,
  tamper_suspected: false,
  low_confidence: false,
  suspicious: false,
};

const PASSED_RECEIPT: TickPayment = {
  status: "pending",
  receipt_path: "receipts/p1.jpg",
  receipt_url: null,
  receipt_ocr_status: "done",
  receipt_flags: CLEAN_FLAGS,
  manual_review_status: "none",
};

describe("FR-014 payment tick rule", () => {
  it("free + joined -> Confirmed (tick)", () => {
    expect(tickFor({ sessionIsFree: true, participantStatus: "joined", payment: null })).toEqual({
      symbol: "✅",
      label: "Confirmed",
    });
  });

  it("free + not in a spot -> no tick", () => {
    for (const participantStatus of ["waitlist", "left", "cancelled"]) {
      expect(tickFor({ sessionIsFree: true, participantStatus, payment: null })).toBeNull();
    }
  });

  it("paid + payment approved -> Paid (tick)", () => {
    expect(
      tickFor({
        sessionIsFree: false,
        participantStatus: "joined",
        payment: { ...PASSED_RECEIPT, status: "approved" },
      }),
    ).toEqual({ symbol: "✅", label: "Paid" });
  });

  it("paid + receipt uploaded + AI check passed -> Pending host approval (tick)", () => {
    expect(
      tickFor({ sessionIsFree: false, participantStatus: "joined", payment: PASSED_RECEIPT }),
    ).toEqual({ symbol: "⏳", label: "Pending host approval" });
  });

  it("paid + check flagged (suspicious) -> Payment check needed (hourglass)", () => {
    const payment: TickPayment = {
      ...PASSED_RECEIPT,
      receipt_flags: { ...CLEAN_FLAGS, suspicious: true, amount_mismatch: true },
      manual_review_status: "needs_review",
    };
    expect(tickFor({ sessionIsFree: false, participantStatus: "joined", payment })).toEqual({
      symbol: "⏳",
      label: "Payment check needed",
    });
  });

  it("paid + check failed -> Payment check needed (hourglass)", () => {
    const payment: TickPayment = {
      ...PASSED_RECEIPT,
      receipt_ocr_status: "failed",
      receipt_flags: null,
    };
    expect(tickFor({ sessionIsFree: false, participantStatus: "joined", payment })).toEqual({
      symbol: "⏳",
      label: "Payment check needed",
    });
  });

  it("paid + no receipt -> Awaiting payment (hourglass)", () => {
    const payment: TickPayment = {
      ...PASSED_RECEIPT,
      receipt_path: null,
      receipt_url: null,
      receipt_ocr_status: "idle",
      receipt_flags: null,
    };
    expect(tickFor({ sessionIsFree: false, participantStatus: "joined", payment })).toEqual({
      symbol: "⏳",
      label: "Awaiting payment",
    });
    expect(tickFor({ sessionIsFree: false, participantStatus: "joined", payment: null })).toEqual({
      symbol: "⏳",
      label: "Awaiting payment",
    });
  });

  it("paid + rejected -> no spot (null)", () => {
    expect(
      tickFor({
        sessionIsFree: false,
        participantStatus: "joined",
        payment: { ...PASSED_RECEIPT, status: "rejected" },
      }),
    ).toBeNull();
  });

  it("paid + not in a spot -> no tick, even with an approved payment", () => {
    expect(
      tickFor({
        sessionIsFree: false,
        participantStatus: "left",
        payment: { ...PASSED_RECEIPT, status: "approved" },
      }),
    ).toBeNull();
  });

  // Negative controls: a clean-looking receipt is not enough if any flag blocks it.
  it("flagged receipt never reaches Pending host approval, whichever flag trips", () => {
    const blockers = [
      { amount_mismatch: true },
      { looks_ai_generated: true },
      { tamper_suspected: true },
      { low_confidence: true },
      { suspicious: true },
    ];
    for (const blocker of blockers) {
      const payment: TickPayment = {
        ...PASSED_RECEIPT,
        receipt_flags: { ...CLEAN_FLAGS, ...blocker },
      };
      expect(tickFor({ sessionIsFree: false, participantStatus: "joined", payment })).toEqual({
        symbol: "⏳",
        label: "Payment check needed",
      });
    }
  });

  it("needs_review alone (set on every payer scan) with clean flags -> Pending host approval (SC-5)", () => {
    const payment: TickPayment = { ...PASSED_RECEIPT, manual_review_status: "needs_review" };
    expect(tickFor({ sessionIsFree: false, participantStatus: "joined", payment })).toEqual({
      symbol: "⏳",
      label: "Pending host approval",
    });
  });

  it("suspicious=true with no single blocking flag -> Payment check needed", () => {
    const payment: TickPayment = {
      ...PASSED_RECEIPT,
      receipt_flags: { ...CLEAN_FLAGS, suspicious: true },
    };
    expect(tickFor({ sessionIsFree: false, participantStatus: "joined", payment })).toEqual({
      symbol: "⏳",
      label: "Payment check needed",
    });
  });

  it("a done check with no flags object is not a pass", () => {
    const payment: TickPayment = { ...PASSED_RECEIPT, receipt_flags: null };
    expect(tickFor({ sessionIsFree: false, participantStatus: "joined", payment })).toEqual({
      symbol: "⏳",
      label: "Payment check needed",
    });
  });
});
