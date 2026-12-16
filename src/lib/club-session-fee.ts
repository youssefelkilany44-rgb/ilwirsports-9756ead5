/**
 * The money line on a club page's session card.
 *
 * Malaysian futsal runs on "RM13 a head, first ten paid get in" (see Reclub's
 * public club pages). A club-page card that shows the time, the venue and the
 * spots but not the price is missing the number a player checks before tapping
 * in, so every session card carries this line.
 *
 * Free stays one word. Paid says what it costs AND what the payment does,
 * because on this platform paying is what confirms the spot — a player who
 * assumes joining the club is the commitment has it backwards.
 */
export function sessionFeeLine(
  feeCents: number | null | undefined,
  currency: string | null | undefined,
): string {
  const cents = typeof feeCents === "number" && Number.isFinite(feeCents) ? feeCents : 0;
  if (cents <= 0) return "Free";
  return `${formatMoney(cents, currency)} · paying confirms your spot`;
}

/** RM 13.00 for MYR, a plain "USD 13.00" for anything else. Display only. */
export function formatMoney(cents: number, currency: string | null | undefined): string {
  const code = (currency || "MYR").toUpperCase();
  const amount = (cents / 100).toFixed(2);
  return code === "MYR" ? `RM ${amount}` : `${code} ${amount}`;
}

/** "1 total member" / "12 total members" — the count strip on Crew & Leadership. */
export function totalMembersLabel(count: number | null | undefined): string {
  const n = typeof count === "number" && Number.isFinite(count) ? count : 0;
  return `${n} total member${n === 1 ? "" : "s"}`;
}
