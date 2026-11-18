import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { shouldShowHostPaymentQr } from "@/lib/payment-qr-visibility";

const view = (status: string | null, method: string | null,
  hasReceipt = false, showChoices = false) =>
  shouldShowHostPaymentQr({ hostMode: false, status, method, hasReceipt, showChoices });

describe("Spec036 R204 QR and paid lineup confirmation state machine", () => {
  it("shows fresh unpaid booking QR first", () => {
    expect(view(null, null)).toBe(true);
    expect(view("pending", null, false)).toBe(true);
  });
  it("hides QR after choosing pay at venue to prevent accidental duplicate payment", () => {
    expect(view("pending", "venue")).toBe(false);
    expect(view("pending", "venue", false, true)).toBe(true);
  });
  it("hides QR after receipt submission while waiting on host or re-upload review", () => {
    expect(view("pending", "upload", true)).toBe(false);
    expect(view("reupload_requested", "upload", true)).toBe(false);
    expect(view("refund_requested", "upload", true)).toBe(false);
    expect(view("pending", "upload", true, true)).toBe(true);
  });
  it("never presents QR to host or after approval/refund", () => {
    expect(view("approved", "upload", true)).toBe(false);
    expect(view("refunded", "upload", true)).toBe(false);
    expect(shouldShowHostPaymentQr({
      hostMode: true, status: null, method: null, hasReceipt: false, showChoices: true,
    })).toBe(false);
  });
  it("still offers QR for a rejected/renewed payment, subject to server authority", () => {
    expect(view("rejected", "upload", true)).toBe(true);
  });
  it("never auto-opens paid 'You're in' over payment QR; manual share remains", () => {
    const route = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
    expect(route).not.toContain("paidYoureInReady");
    expect(route).not.toContain("paidYoureInShownRef");
    expect(route).not.toContain('paidTick?.label === "Pending host approval"');
    expect(route).toContain("if (result.free)");
    expect(route).toContain("setPaymentChoiceOpen(true)");
    expect(route).toContain("youreIn && youreIn.free && !paymentChoiceOpen");
    expect(route).toContain('data-testid="lineup-share-cta"');
  });
  it("keeps the host QR first when due, and the paid status notice when recorded", () => {
    const stage = readFileSync("src/components/sessions/CinematicPaymentStage.tsx", "utf8");
    expect(stage).toContain("shouldShowHostPaymentQr");
    expect(stage).toContain('data-testid="recorded-payment-no-duplicate"');
    expect(stage).toContain("{showHostPaymentQr && (");
  });
});
