import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  PAID_SESSION_NEEDS_QR_MESSAGE,
  REMOVE_QR_WHILE_PAID_MESSAGE,
  assertSessionPayment,
  checkSessionPayment,
  checkSessionPaymentPatch,
  perHeadCents,
  sessionPaymentGap,
  splitBreakdown,
} from "@/lib/session-payment-rules";

const QR = "https://x.supabase.co/storage/v1/object/sign/manual-payments/a.png";

describe("split equally actually divides", () => {
  it("divides the host's total by the head count", () => {
    // The bug: RM 120 entered as "split equally" charged RM 120 to each of 12.
    expect(perHeadCents("split", 12000, 12)).toBe(1000);
  });

  it("leaves fixed price alone — it is already per head", () => {
    expect(perHeadCents("fixed", 1200, 12)).toBe(1200);
  });

  it("is zero for a free session whatever was typed", () => {
    expect(perHeadCents("free", 9900, 10)).toBe(0);
  });

  it("rounds up so the host is never left short", () => {
    // 100.00 / 3 = 33.333. Rounding down collects 99.99 and the host covers 1 sen.
    expect(perHeadCents("split", 10000, 3)).toBe(3334);
    expect(splitBreakdown(10000, 3)).toMatchObject({
      perHeadCents: 3334,
      collectedCents: 10002,
      roundingCents: 2,
    });
  });

  it("reports no rounding when the bill divides cleanly", () => {
    expect(splitBreakdown(12000, 12).roundingCents).toBe(0);
  });

  it("never divides by zero", () => {
    expect(perHeadCents("split", 5000, 0)).toBe(5000);
    expect(splitBreakdown(5000, 0).heads).toBe(1);
  });

  it("treats a negative or missing amount as nothing owed", () => {
    expect(perHeadCents("split", -500, 4)).toBe(0);
    expect(perHeadCents("fixed", 0, 4)).toBe(0);
  });
});

describe("a paid session must carry a QR", () => {
  it("rejects a fee with no QR", () => {
    const r = checkSessionPayment({ fee_cents: 1200, payment_qr_url: null });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe(PAID_SESSION_NEEDS_QR_MESSAGE);
  });

  it("rejects a whitespace-only QR, which is not a QR", () => {
    expect(checkSessionPayment({ fee_cents: 1200, payment_qr_url: "   " }).ok).toBe(false);
  });

  it("accepts a fee with a QR", () => {
    expect(checkSessionPayment({ fee_cents: 1200, payment_qr_url: QR }).ok).toBe(true);
  });

  it("accepts a free session with no QR", () => {
    expect(checkSessionPayment({ fee_cents: 0, payment_qr_url: null }).ok).toBe(true);
    expect(checkSessionPayment({}).ok).toBe(true);
  });

  it("throws the sentence the host reads in the wizard", () => {
    expect(() => assertSessionPayment({ fee_cents: 500 })).toThrow(PAID_SESSION_NEEDS_QR_MESSAGE);
    expect(() => assertSessionPayment({ fee_cents: 500, payment_qr_url: QR })).not.toThrow();
  });
});

describe("editing one half of the pair is still checked against the other", () => {
  it("blocks raising the fee on a session that has no QR", () => {
    const r = checkSessionPaymentPatch(
      { fee_cents: 0, payment_qr_url: null },
      { fee_cents: 1500 },
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe(PAID_SESSION_NEEDS_QR_MESSAGE);
  });

  it("blocks removing the QR from a session that still charges", () => {
    const r = checkSessionPaymentPatch(
      { fee_cents: 1500, payment_qr_url: QR },
      { payment_qr_url: null },
    );
    expect(r.ok).toBe(false);
    // A different action deserves a different sentence — "upload a QR" is
    // useless advice to someone who just deleted one on purpose.
    expect(r.reason).toBe(REMOVE_QR_WHILE_PAID_MESSAGE);
  });

  it("allows removing the QR while dropping the fee in the same edit", () => {
    expect(
      checkSessionPaymentPatch(
        { fee_cents: 1500, payment_qr_url: QR },
        { payment_qr_url: null, fee_cents: 0 },
      ).ok,
    ).toBe(true);
  });

  it("allows swapping the QR on a paid session", () => {
    expect(
      checkSessionPaymentPatch({ fee_cents: 1500, payment_qr_url: QR }, { payment_qr_url: QR + "2" })
        .ok,
    ).toBe(true);
  });

  it("leaves an untouched field untouched", () => {
    // Editing only the title must not trip the money rule.
    expect(checkSessionPaymentPatch({ fee_cents: 1500, payment_qr_url: QR }, {}).ok).toBe(true);
  });
});

describe("already-live sessions", () => {
  it("flags a paid session with no QR so the host can be told", () => {
    // No validator will ever run on a session created before this rule existed.
    expect(sessionPaymentGap({ fee_cents: 1200, payment_qr_url: null })).toBe("missing_qr");
    expect(sessionPaymentGap({ fee_cents: 1200, payment_qr_url: QR })).toBe("none");
    expect(sessionPaymentGap({ fee_cents: 0, payment_qr_url: null })).toBe("none");
    expect(sessionPaymentGap(null)).toBe("none");
  });
});

describe("every door that writes money consults the rule", () => {
  // Three server functions can set a fee or a QR. A guard on one of them is a
  // guard on none: the wizard, the QR editor and the general field editor all
  // reach the same column.
  const doors = [
    ["src/lib/sessions.functions.ts", "createSession"],
    ["src/lib/session-manage.functions.ts", "updateSessionPaymentQr / updateSessionFields"],
  ] as const;

  for (const [file, label] of doors) {
    it(`${label} imports the shared rule`, () => {
      const src = readFileSync(file, "utf8");
      expect(src).toContain("session-payment-rules");
    });
  }

  it("the wizard cannot advance past the fee step without a QR", () => {
    const src = readFileSync("src/routes/sessions.new.tsx", "utf8");
    const fn = src.slice(src.indexOf("function canAdvance"));
    const body = fn.slice(0, fn.indexOf("\n  }"));
    // Step 3 is the fee/QR step and used to be a bare `return true`.
    expect(body).toContain("checkSessionPayment");
  });
});

describe("the QR reaches the player", () => {
  it("renders outside the upload branch, so it is visible at idle", () => {
    // It used to live inside `{stage === "upload" && ...}`: a player had to
    // guess the pay-me code was behind a button labelled "Upload receipt".
    const src = readFileSync("src/components/sessions/CinematicPaymentStage.tsx", "utf8");
    const beforeStages = src.slice(0, src.indexOf("<AnimatePresence"));
    expect(beforeStages).toContain("<HostQrPanel");
  });

  it("says something when the host never uploaded one", () => {
    // `{paymentQrUrl && <img/>}` drew nothing at all on a paid session with no
    // QR, which reads to the player as "I am looking in the wrong place".
    const src = readFileSync("src/components/sessions/CinematicPaymentStage.tsx", "utf8");
    const panel = src.slice(src.indexOf("function HostQrPanel"));
    const body = panel.slice(0, panel.indexOf("function StatusTimeline"));
    expect(body).toContain('tx("cps.noQrTitle")');
    expect(body).toContain('tx("sessions.pay.payAtVenue")');
  });

  it("tells the host of an already-live session that nobody can pay them", () => {
    const src = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
    expect(src).toContain("sessionPaymentGap");
    expect(src).toContain("Players can&apos;t pay this session");
  });

  it("stores the per-head fee, not the whole bill", () => {
    const src = readFileSync("src/routes/sessions.new.tsx", "utf8");
    // The wizard routes the fee through wizardFeeCents, which delegates to
    // perHeadCents with the fee mode — the whole bill never reaches the server.
    const call = src.slice(src.indexOf("fee_cents: wizardFeeCents"));
    expect(call.slice(0, 120)).toContain("wizardFeeCents(form");
    const fn = src.slice(src.indexOf("function wizardFeeCents"));
    expect(fn).toContain("perHeadCents(form.fee_mode");
    // The raw entered amount must not be what reaches the server any more.
    expect(src).not.toContain('fee_cents: form.fee_mode === "free" ? 0 : Number(form.fee_cents)');
  });
});

describe("the host is told why an edit was refused", () => {
  it("both money-rule messages survive the manage sheet's error allowlist", () => {
    // ManageSessionSheet hides raw server text behind generic copy unless the
    // message is explicitly allowlisted. A blocked host who reads "something
    // went wrong" never learns that the fee and the QR are one setting.
    const src = readFileSync("src/components/sessions/ManageSessionSheet.tsx", "utf8");
    expect(src).toMatch(/Add your DuitNow QR before charging/);
    expect(src).toMatch(/Removing the QR would leave paying players/);
    // And the sentences the server actually throws must still start that way.
    expect(PAID_SESSION_NEEDS_QR_MESSAGE.startsWith("Add your DuitNow QR before charging")).toBe(
      true,
    );
    expect(
      REMOVE_QR_WHILE_PAID_MESSAGE.startsWith("Removing the QR would leave paying players"),
    ).toBe(true);
  });
});
