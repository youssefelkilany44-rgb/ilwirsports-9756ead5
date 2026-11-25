export type FreeClaimAttemptInput = {
  productId: string;
  variantId: string;
  email?: string | null;
  shipping?: Record<string, string> | null;
};
type Request = {
  product_id: string;
  variant_id: string;
  email: string | null;
  shipping?: Record<string, string>;
  idempotency_key: string;
};
export type FreeClaimAttempt = {
  owner: string;
  fingerprint: string;
  request: Request;
  confirmationPending: boolean;
};

const newKey = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  "fc_" + Date.now() + "_" + Math.random().toString(36).slice(2);

/** Memory-only attempt state. A retry cannot silently change an uncertain request. */
export function prepareFreeClaimAttempt(
  previous: FreeClaimAttempt | null,
  owner: string,
  input: FreeClaimAttemptInput,
  createKey = newKey,
): { state: "ready" | "changed"; attempt: FreeClaimAttempt } {
  const request = {
    product_id: input.productId,
    variant_id: input.variantId,
    email: input.email?.trim().toLowerCase() || null,
    shipping: input.shipping
      ? Object.fromEntries(
          Object.entries(input.shipping)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, value]) => [key, value.trim()]),
        )
      : undefined,
  };
  const fingerprint = JSON.stringify(request);
  const sameLine =
    previous?.owner === owner &&
    previous.request.product_id === input.productId &&
    previous.request.variant_id === input.variantId;
  if (previous && sameLine && previous.fingerprint === fingerprint)
    return { state: "ready", attempt: previous };
  if (previous && sameLine && previous.confirmationPending)
    return { state: "changed", attempt: previous };
  const frozen = Object.freeze({
    ...request,
    ...(request.shipping ? { shipping: Object.freeze(request.shipping) } : {}),
    idempotency_key: createKey(),
  });
  return {
    state: "ready",
    attempt: {
      owner,
      fingerprint,
      request: frozen,
      confirmationPending: false,
    },
  };
}
