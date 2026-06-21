/**
 * Inline breakdown for paid third-party-organizer competitions on the entry checkout.
 * Hides itself entirely on platform-organized comps (no commission).
 */
export function CheckoutCommissionBreakdown({
  amountCents,
  commissionRateBps,
  currency = "RM",
}: {
  amountCents: number;
  commissionRateBps: number | null | undefined;
  currency?: string;
}) {
  if (!commissionRateBps || commissionRateBps <= 0 || amountCents <= 0) return null;
  const fee = Math.floor((amountCents * commissionRateBps) / 10000);
  const net = amountCents - fee;
  const fmt = (c: number) => `${currency} ${(c / 100).toFixed(2)}`;
  return (
    <div className="mt-1 text-xs text-muted-foreground">
      Entry {fmt(amountCents)} · ILWIR platform fee {fmt(fee)} · Goes to organizer {fmt(net)}
    </div>
  );
}
