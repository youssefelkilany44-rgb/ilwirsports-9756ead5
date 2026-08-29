/**
 * The two money rules a session has to obey, defined once.
 *
 * Both existed only as UI labels before, which is how the live app ended up
 * with a session that charges players RM 12 and shows them nothing to pay to.
 *
 * 1. A session that charges a fee must carry a DuitNow QR.
 *    The creation wizard let a host pick "Fixed price 12 MYR", skip the QR
 *    uploader and press Next — `canAdvance(3)` returned a bare `true` — and
 *    the server took it. Players then reach a payment stage that renders no
 *    QR at all, because `{paymentQrUrl && ...}` is silent when it is null.
 *    They are asked for money with no way to send it.
 *
 * 2. "Split equally" has to actually divide.
 *    There is no `fee_mode` column: the three pills collapse into one
 *    `fee_cents`, which every consumer reads as PER PERSON ("Join cost: MYR
 *    12.00 per person"). A host entering RM 120 of court rental under
 *    "Split equally" was charging RM 120 to each of twelve players.
 *    The split is resolved here, at creation, so the stored value stays the
 *    per-head number the rest of the app already assumes — no migration, and
 *    nothing downstream has to learn a new column.
 */

/** Shown to the host, and thrown by the server. One sentence, one fix. */
export const PAID_SESSION_NEEDS_QR_MESSAGE =
  "Add your DuitNow QR before charging a fee — players can't pay a session that shows no payment details.";

export const REMOVE_QR_WHILE_PAID_MESSAGE =
  "Removing the QR would leave paying players with no way to pay. Set the fee to Free first, or upload a replacement QR.";

export type FeeMode = "free" | "split" | "fixed";

/**
 * What each player pays.
 *
 * Split rounds UP: a host covering a fixed court rental must not end the night
 * short. RM 100 across 3 players is 33.34 each (100.02 collected), never 33.33
 * (99.99 collected, host pays the difference).
 */
export function perHeadCents(mode: FeeMode, enteredCents: number, capacity: number): number {
  if (mode === "free") return 0;
  const entered = Math.max(0, Math.round(enteredCents || 0));
  if (mode !== "split") return entered;
  const heads = Math.max(1, Math.floor(capacity || 1));
  return Math.ceil(entered / heads);
}

export type SplitBreakdown = {
  /** What the host typed — the whole bill. */
  totalCents: number;
  heads: number;
  perHeadCents: number;
  /** perHead × heads. Rounding up means this can exceed the bill by a few sen. */
  collectedCents: number;
  /** Sen collected above the bill, so the host is never surprised by it. */
  roundingCents: number;
};

export function splitBreakdown(totalCents: number, capacity: number): SplitBreakdown {
  const total = Math.max(0, Math.round(totalCents || 0));
  const heads = Math.max(1, Math.floor(capacity || 1));
  const per = perHeadCents("split", total, heads);
  const collected = per * heads;
  return {
    totalCents: total,
    heads,
    perHeadCents: per,
    collectedCents: collected,
    roundingCents: collected - total,
  };
}

export type PaymentSetup = {
  fee_cents?: number | null;
  payment_qr_url?: string | null;
};

export type PaymentCheck = { ok: boolean; reason?: string };

/**
 * Is this session's money setup coherent? Used by the wizard's Next button and
 * by every server function that can write a fee or a QR.
 */
export function checkSessionPayment(next: PaymentSetup): PaymentCheck {
  const fee = Math.max(0, Math.round(next.fee_cents ?? 0));
  const qr = (next.payment_qr_url ?? "").trim();
  if (fee > 0 && !qr) return { ok: false, reason: PAID_SESSION_NEEDS_QR_MESSAGE };
  return { ok: true };
}

/** Server-side form: throws the same sentence the host reads in the wizard. */
export function assertSessionPayment(next: PaymentSetup): void {
  const check = checkSessionPayment(next);
  if (!check.ok) throw new Error(check.reason);
}

/**
 * Merge a partial edit over the session as it stands, so a host who changes
 * only ONE half of the pair is still checked against the other. Raising the
 * fee on a QR-less session and clearing the QR on a paid one are the same
 * violation reached from opposite directions.
 */
export function checkSessionPaymentPatch(
  current: PaymentSetup,
  patch: PaymentSetup,
): PaymentCheck {
  const merged: PaymentSetup = {
    fee_cents: patch.fee_cents !== undefined ? patch.fee_cents : current.fee_cents,
    payment_qr_url:
      patch.payment_qr_url !== undefined ? patch.payment_qr_url : current.payment_qr_url,
  };
  const check = checkSessionPayment(merged);
  if (check.ok) return check;
  // Clearing the QR reads differently from setting a fee, so say which one happened.
  const clearing =
    patch.payment_qr_url !== undefined &&
    !(patch.payment_qr_url ?? "").trim() &&
    !!(current.payment_qr_url ?? "").trim();
  return { ok: false, reason: clearing ? REMOVE_QR_WHILE_PAID_MESSAGE : check.reason };
}

/**
 * For the host banner on an ALREADY-LIVE session. Sessions created before this
 * rule existed can still be paid-with-no-QR, and no validator will ever run on
 * them again — the host has to be told, on the session itself.
 */
export function sessionPaymentGap(session: PaymentSetup | null | undefined): "none" | "missing_qr" {
  if (!session) return "none";
  return checkSessionPayment(session).ok ? "none" : "missing_qr";
}
