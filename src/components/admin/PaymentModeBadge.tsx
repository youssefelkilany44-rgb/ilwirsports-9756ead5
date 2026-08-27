import { orderPaymentMode, paymentModeBadge } from "@/lib/payment-mode";

/**
 * Marks an order as a sandbox test, a live payment, or unverified.
 *
 * Only the states that need an operator's attention are drawn. A live order in
 * a live store is the expected case and stays silent — badging every row would
 * make the badge invisible, which is exactly what must not happen to the test
 * marker sitting next to real money.
 */
export function PaymentModeBadge({
  order,
  className = "",
}: {
  order: { payment_mode?: string | null } | null | undefined;
  className?: string;
}) {
  const mode = orderPaymentMode(order);
  const badge = paymentModeBadge(mode);
  if (!badge.prominent) return null;

  const tone =
    badge.tone === "test"
      ? "bg-amber-500/20 text-amber-100 ring-amber-400/40"
      : "bg-sky-500/15 text-sky-100 ring-sky-400/30";

  return (
    <span
      title={badge.detail}
      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1 ${tone} ${className}`}
    >
      {badge.label}
    </span>
  );
}
