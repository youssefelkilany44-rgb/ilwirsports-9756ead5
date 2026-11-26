/** Client evidence checks only. Never replaces server authorization or pricing. */
export function isReceiptIdentifier(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) &&
    value !== "00000000-0000-0000-0000-000000000000";
}

export function parseConfirmedFreeClaimReceipt(value: unknown, guest: boolean) {
  if (!value || typeof value !== "object") return null;
  const receipt = value as Record<string, unknown>;
  if (!isReceiptIdentifier(receipt.order_id)) return null;
  if (guest) {
    if (!isReceiptIdentifier(receipt.guest_token)) return null;
    return { orderId: receipt.order_id, guestToken: receipt.guest_token };
  }
  // The signed receipt is account-authorized. Do not navigate on an unexpected
  // bearer receipt or silently discard it.
  if (receipt.guest_token !== null) return null;
  return { orderId: receipt.order_id, guestToken: null };
}

/** Tickets are issued by the current application, not an arbitrary HTTPS host.
 * Never rewrite a cross-environment URL (including a production URL in QA). */
export function verifiedLibraryTicket(value: unknown, appOrigin: string): string | null {
  if (!value || typeof value !== "object") return null;
  const reply = value as Record<string, unknown>;
  if (reply.ok !== true || typeof reply.url !== "string" ||
      typeof reply.expiresIn !== "number" || !Number.isSafeInteger(reply.expiresIn) ||
      reply.expiresIn <= 0 || reply.expiresIn > 60) return null;
  try {
    const url = new URL(reply.url);
    const prefix = "/api/store/ticket/";
    if (url.protocol !== "https:" || url.origin !== appOrigin || url.username ||
        url.password || url.search || url.hash || !url.pathname.startsWith(prefix) ||
        !isReceiptIdentifier(url.pathname.slice(prefix.length))) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** A malformed list is not an empty library or permission to fetch a file. */
export function requireGuestDownloadItems(value: unknown) {
  const items = (value as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) throw new Error("guest_downloads_unavailable");
  const seen = new Set<string>();
  return items.map((item: unknown) => {
    const row = item as { entitlementId?: unknown; title?: unknown; downloadsLeft?: unknown } | null;
    if (!row || !isReceiptIdentifier(row.entitlementId) || seen.has(row.entitlementId.toLowerCase()) ||
        (row.title !== null && typeof row.title !== "string") || typeof row.downloadsLeft !== "number" ||
        !Number.isSafeInteger(row.downloadsLeft) || row.downloadsLeft < 0) throw new Error("guest_downloads_unavailable");
    seen.add(row.entitlementId.toLowerCase());
    return { entitlementId: row.entitlementId, title: row.title, downloadsLeft: row.downloadsLeft };
  });
}
