// LES guest cart: the shop has no customer login, so the bag lives in
// localStorage, scoped to the LES store and fully separate from the ILWIR
// server-side cart. v2 lines carry product/variant ids, unit price, thumb,
// custom dimensions and rails so checkout and revalidation never trust stale
// money. Old slug-only v1 lines upgrade in place on the next validate.
import {
  lesEffectiveUnitPrice,
  lesRails,
  lesVariantFor,
  type LesPaymentRails,
  type LesProduct,
} from "@/lib/les/catalog";

export type LesCustomSize = {
  width: string;
  height: string;
  unit: "cm" | "ft";
  note: string;
};

export type LesCartLine = {
  slug: string;
  title: string;
  finish: string | null;
  size: string | null;
  qty: number;
  product_id?: string;
  variant_id?: string | null;
  unit_price_cents?: number | null;
  currency?: string;
  thumb_url?: string | null;
  custom?: LesCustomSize | null;
  rails?: LesPaymentRails | null;
};

const KEY = "les_cart_v1";
export const LES_GUEST_ORDERS_KEY = "les_guest_orders_v1";
/** Delivery country picked on a product page, so the drawer and checkout agree. */
export const LES_COUNTRY_KEY = "les_country";
export function readLesCountry(): string {
  if (typeof window === "undefined") return "MY";
  try {
    const v = window.localStorage.getItem(LES_COUNTRY_KEY);
    return v && v.length <= 8 ? v : "MY";
  } catch {
    return "MY";
  }
}
export function writeLesCountry(country: string) {
  if (typeof window === "undefined") return;
  try {
    if (country) window.localStorage.setItem(LES_COUNTRY_KEY, country);
  } catch {
    /* storage full or blocked: the drawer falls back to MY */
  }
}

export function readLesCart(): LesCartLine[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (l): l is LesCartLine =>
        l && typeof l.slug === "string" && typeof l.title === "string" &&
        typeof l.qty === "number" && l.qty > 0,
    );
  } catch {
    return [];
  }
}

export function writeLesCart(lines: LesCartLine[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    // Storage full or blocked: the cart stays in memory for this page.
  }
}

export function addToLesCart(line: LesCartLine): LesCartLine[] {
  const cart = readLesCart();
  const sameCustom = (a?: LesCustomSize | null, b?: LesCustomSize | null) =>
    JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const idx = cart.findIndex(
    (l) => l.slug === line.slug && l.finish === line.finish && l.size === line.size && sameCustom(l.custom, line.custom),
  );
  if (idx >= 0) cart[idx] = { ...cart[idx], qty: cart[idx].qty + line.qty };
  else cart.push(line);
  writeLesCart(cart);
  return cart;
}

export function setLesCartQty(index: number, qty: number): LesCartLine[] {
  const cart = readLesCart();
  if (index >= 0 && index < cart.length) {
    if (qty <= 0) cart.splice(index, 1);
    else cart[index] = { ...cart[index], qty };
  }
  writeLesCart(cart);
  return cart;
}

export function removeLesCartLine(index: number): { lines: LesCartLine[]; removed: LesCartLine | null } {
  const cart = readLesCart();
  let removed: LesCartLine | null = null;
  if (index >= 0 && index < cart.length) {
    removed = cart[index];
    cart.splice(index, 1);
  }
  writeLesCart(cart);
  return { lines: cart, removed };
}

export function restoreLesCartLine(index: number, line: LesCartLine): LesCartLine[] {
  const cart = readLesCart();
  cart.splice(Math.min(index, cart.length), 0, line);
  writeLesCart(cart);
  return cart;
}

export function clearLesCart(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

export function lesCartCount(cart: LesCartLine[]): number {
  return cart.reduce((n, l) => n + l.qty, 0);
}

export function lesCartSubtotal(cart: LesCartLine[]): number {
  return cart.reduce((sum, l) => sum + (l.unit_price_cents ?? 0) * l.qty, 0);
}

/** Re-validate the saved cart against the live catalogue: refresh price /
 * thumb / rails, keep custom dimensions, drop lines whose product or rail
 * disappeared. Returns the cleaned cart plus human-readable change notes. */
export function validateLesCartAgainstLiveCatalog(
  cart: LesCartLine[],
  products: LesProduct[],
): { lines: LesCartLine[]; changes: string[] } {
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const lines: LesCartLine[] = [];
  const changes: string[] = [];
  for (const l of cart) {
    const p = bySlug.get(l.slug);
    if (!p) {
      changes.push(`${l.title} is no longer available and was removed.`);
      continue;
    }
    const variant = lesVariantFor(p, l.finish, l.size);
    const unit = lesEffectiveUnitPrice(p, variant);
    const rails = lesRails(p);
    const next: LesCartLine = {
      ...l,
      title: p.title,
      product_id: p.id,
      variant_id: variant?.id ?? null,
      unit_price_cents: unit,
      currency: p.currency,
      thumb_url: p.thumb_url,
      rails,
    };
    if (l.unit_price_cents != null && l.unit_price_cents !== unit) {
      changes.push(`${p.title}: price updated to the latest amount.`);
    }
    if (!rails.whatsapp && !rails.hitpay && !rails.duitnow) {
      changes.push(`${p.title} cannot be ordered right now and was removed.`);
      continue;
    }
    lines.push(next);
  }
  return { lines, changes };
}

/** Free-shipping progress for the given country from les_shipping_rates. */
export function lesFreeShippingProgress(
  cart: LesCartLine[],
  rates: Array<{ region: string; rate_cents: number; free_above_cents: number | null }>,
  country = "MY",
): { freeAbove: number | null; remaining: number | null; unlocked: boolean } {
  const rate = rates.find((r) => r.region === country) ?? rates.find((r) => r.region === "MY");
  if (!rate || rate.free_above_cents == null) return { freeAbove: null, remaining: null, unlocked: false };
  const subtotal = lesCartSubtotal(cart);
  const remaining = Math.max(0, rate.free_above_cents - subtotal);
  return { freeAbove: rate.free_above_cents, remaining, unlocked: remaining === 0 && subtotal > 0 };
}

/** Mixed-rail guard: which rails every line supports. */
export function lesCartRailSupport(cart: LesCartLine[]): { whatsappAll: boolean; onlineAll: boolean; mixed: boolean } {
  const whatsappAll = cart.length > 0 && cart.every((l) => l.rails?.whatsapp !== false);
  const onlineAll = cart.length > 0 && cart.every((l) => l.rails?.hitpay === true || l.rails?.duitnow === true);
  return { whatsappAll, onlineAll, mixed: cart.length > 0 && !whatsappAll && !onlineAll };
}
