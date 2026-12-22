/**
 * Guest bag — the line a signed-out visitor last added, kept in this browser.
 *
 * Guest checkout takes one variant per link (/checkout/guest?variant=…), so the
 * guest bag holds a single line rather than a basket: the newest add replaces
 * the previous one, which is exactly what the guest checkout can honour.
 *
 * Signed-in carts are unaffected — they live server-side in carts/cart_items.
 * Nothing here touches the database, RLS or the money path.
 *
 * The snapshot (title, price, image) is what the shopper saw when they added the
 * line. The cart page re-reads the live price from the public catalogue and
 * prefers it, so a price change is never hidden behind a stale snapshot.
 */

export type GuestBagLine = {
  variantId: string;
  slug: string;
  qty: number;
  title?: string | null;
  priceCents?: number | null;
  currency?: string | null;
  imageUrl?: string | null;
  addedAt: string;
};

export const GUEST_BAG_KEY = "ilwir.guest.bag.v1";

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    // Safari private mode and hardened browsers throw on access.
    return null;
  }
}

export function readGuestBag(): GuestBagLine | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(GUEST_BAG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GuestBagLine> | null;
    if (!parsed || typeof parsed.variantId !== "string" || !parsed.variantId) return null;
    const qty = typeof parsed.qty === "number" && parsed.qty > 0 ? Math.min(100, Math.floor(parsed.qty)) : 1;
    return {
      variantId: parsed.variantId,
      slug: typeof parsed.slug === "string" ? parsed.slug : "",
      qty,
      title: parsed.title ?? null,
      priceCents: typeof parsed.priceCents === "number" ? parsed.priceCents : null,
      currency: parsed.currency ?? null,
      imageUrl: parsed.imageUrl ?? null,
      addedAt: typeof parsed.addedAt === "string" ? parsed.addedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeGuestBag(line: Omit<GuestBagLine, "addedAt"> & { addedAt?: string }): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(
      GUEST_BAG_KEY,
      JSON.stringify({ ...line, addedAt: line.addedAt ?? new Date().toISOString() }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearGuestBag(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(GUEST_BAG_KEY);
  } catch {
    /* Restricted storage: nothing to clear. */
  }
}

export function guestCheckoutHref(line: GuestBagLine): string {
  const params = new URLSearchParams({ variant: line.variantId, qty: String(line.qty || 1) });
  if (line.slug) params.set("slug", line.slug);
  return `/checkout/guest?${params.toString()}`;
}
