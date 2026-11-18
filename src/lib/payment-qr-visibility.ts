/** R204: once a genuine venue choice or receipt is recorded, do not keep
 * displaying a QR that suggests a SECOND transfer. Showing explicit change
 * choices is the only way to make the QR visible again. */
export function shouldShowHostPaymentQr(input: {
  hostMode: boolean;
  status: string | null | undefined;
  method: string | null | undefined;
  hasReceipt: boolean;
  showChoices: boolean;
}): boolean {
  const { hostMode, status, method, hasReceipt, showChoices } = input;
  if (hostMode || status === "approved" || status === "refunded") return false;
  const recorded = ["pending", "reupload_requested", "refund_requested"].includes(status ?? "") &&
    (method === "venue" || hasReceipt);
  return showChoices || !recorded;
}
