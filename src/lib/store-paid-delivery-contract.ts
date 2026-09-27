export type StorePaidDeliveryOutboxOwnership = {
  merchantEmailOwned: boolean;
  buyerReceiptOwned: boolean;
  lookupFailed: boolean;
};

/** Use durable job rows, not quote shape, so legacy paid orders remain replayable. */
export function resolveStorePaidDeliveryOutboxOwnership(lookup: {
  data: readonly { kind: string }[] | null;
  error: { code?: string | null } | null;
}): StorePaidDeliveryOutboxOwnership {
  if (lookup.error) {
    const relationMissing = ["PGRST205", "42P01"].includes(lookup.error.code ?? "");
    return {
      merchantEmailOwned: !relationMissing,
      buyerReceiptOwned: !relationMissing,
      lookupFailed: !relationMissing,
    };
  }

  const kinds = new Set((lookup.data ?? []).map((job) => job.kind));
  return {
    merchantEmailOwned: kinds.has("merchant_email"),
    buyerReceiptOwned: kinds.has("buyer_receipt"),
    lookupFailed: false,
  };
}
