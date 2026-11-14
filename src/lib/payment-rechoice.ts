/**
 * Session payment re-choice, never settlement. An existing paid/refunded record
 * must remain authoritative even after a player leaves and re-joins.
 */
export function mayChangeUnsettledPayment(status: string | null | undefined): boolean {
  return status === "pending" || status === "rejected" || status === "reupload_requested";
}

export function shouldOfferPaymentChoices(
  status: string | null | undefined,
  freshChoiceRequested: boolean,
): boolean {
  if (!status) return true;
  return freshChoiceRequested && mayChangeUnsettledPayment(status);
}
