import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolveSessionPaymentExpectedCents } from "@/lib/sessions/split-halves-payment.server";

const query = (result: any) => ({
  select() { return this; },
  eq() { return this; },
  async maybeSingle() { return result; },
});
const supabase = (config: any, booking?: any) => ({
  from(name: string) {
    return name === "session_split_halves" ? query(config) : query(booking);
  },
});

describe("A102 one host QR, selected amount and receipts", () => {
  const base = { sessionId: "new", userId: "player", legacyFeeCents: 1800 };
  it("does not read any new table on old sessions when mode is off", async () => {
    const client = { from() { throw Error("Legacy route must not read split tables"); } };
    expect(await resolveSessionPaymentExpectedCents(client, { ...base, splitModeEnabled: false })).toBe(1800);
  });
  it("retains normal full fee for a session without package config", async () => {
    const client = supabase({ data: null, error: null });
    expect(await resolveSessionPaymentExpectedCents(client, { ...base, splitModeEnabled: true })).toBe(1800);
  });
  it("uses the signed-in player's immutable 2H amount instead of full fee", async () => {
    const client = supabase(
      { data: { halves_count: 3 }, error: null },
      { data: { halves_selected: 2, amount_cents_snapshot: 1300 }, error: null },
    );
    expect(await resolveSessionPaymentExpectedCents(client, { ...base, splitModeEnabled: true })).toBe(1300);
  });
  it("refuses to review payment if the booking/fee cannot be verified", async () => {
    const client = supabase({ data: { halves_count: 3 }, error: null }, { data: null, error: null });
    await expect(resolveSessionPaymentExpectedCents(client, { ...base, splitModeEnabled: true }))
      .rejects.toThrow(/PAYMENT_BOOKING_MISSING/);
    const bad = supabase({ data: null, error: new Error("permission denied") });
    await expect(resolveSessionPaymentExpectedCents(bad, { ...base, splitModeEnabled: true }))
      .rejects.toThrow(/FEE_LOOKUP_FAILED/);
  });
  it("only introduces the per-tier amount above the SAME uploaded QR for opt-in mode", () => {
    const stage = readFileSync("src/components/sessions/CinematicPaymentStage.tsx", "utf8");
    const ocr = readFileSync("src/lib/payments-flow.functions.ts", "utf8");
    const hostConsole = readFileSync("src/routes/sessions_.$sessionId.payments.tsx", "utf8");
    expect(stage).toContain('data-testid="split-halves-qr-amount"');
    expect(stage).toContain('src={url}');
    expect(stage).toContain('data-testid="split-halves-qr-amount"');
    // Copy lives in i18n now; the en strings are "PAY EXACT AMOUNT" / "Save DuitNow QR image".
    expect(stage).toContain('tx("cps.payExact")');
    expect(stage).toContain('aria-label={tx("cps.saveQrAria")}');
    expect(stage).not.toContain('className="mb-3 rounded-xl bg-emerald-950 px-3 py-3"');
    expect(stage).toContain("splitHalvesPackageLabel = null");
    expect(ocr).toContain("resolveSessionPaymentExpectedCents");
    expect(hostConsole).toContain('data-testid="split-halves-payment-badge"');
  });
});
