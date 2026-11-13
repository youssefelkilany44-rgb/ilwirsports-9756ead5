/**
 * A102 expected amount for receipt OCR and payment moderation.
 * Never trust submitted receipt values or user-provided package prices.
 * Release-gated by caller until the additive database migration is deployed.
 */
export async function resolveSessionPaymentExpectedCents(
  sb: any,
  args: {
    sessionId: string;
    userId: string;
    legacyFeeCents: number | null;
    splitModeEnabled: boolean;
  },
): Promise<number | null> {
  if (!args.splitModeEnabled) return args.legacyFeeCents;
  const { data: config, error: configError } = await sb
    .from("session_split_halves")
    .select("halves_count")
    .eq("session_id", args.sessionId)
    .maybeSingle();
  if (configError) {
    throw new Error("SPLIT_HALVES_FEE_LOOKUP_FAILED: could not determine whether this session uses packages.");
  }
  if (!config) return args.legacyFeeCents; // legacy unaffected

  const { data: booking, error: bookingError } = await sb
    .from("session_split_halves_bookings")
    .select("halves_selected, amount_cents_snapshot")
    .eq("session_id", args.sessionId)
    .eq("user_id", args.userId)
    .maybeSingle();
  if (
    bookingError ||
    !booking ||
    !Number.isInteger(booking.amount_cents_snapshot) ||
    booking.amount_cents_snapshot < 0 ||
    booking.amount_cents_snapshot > 100_000
  ) {
    // A missing/forged selection must never fall back to a different fee.
    throw new Error("SPLIT_HALVES_PAYMENT_BOOKING_MISSING: contact the session host before reviewing the receipt.");
  }
  return booking.amount_cents_snapshot;
}
