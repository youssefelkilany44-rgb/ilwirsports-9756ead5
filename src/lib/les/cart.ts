// LES guest cart: the shop has no customer login, so the bag lives in
// localStorage, scoped to the LES store and fully separate from the ILWIR
// server-side cart. Checkout happens over WhatsApp (the shop's real flow).

export type LesCartLine = {
  slug: string;
  title: string;
  finish: string | null;
  size: string | null;
  qty: number;
};

const KEY = "les_cart_v1";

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
  const idx = cart.findIndex(
    (l) => l.slug === line.slug && l.finish === line.finish && l.size === line.size,
  );
  if (idx >= 0) {
    cart[idx] = { ...cart[idx], qty: cart[idx].qty + line.qty };
  } else {
    cart.push(line);
  }
  writeLesCart(cart);
  return cart;
}

export function setLesCartQty(slug: string, finish: string | null, size: string | null, qty: number): LesCartLine[] {
  const cart = readLesCart();
  const idx = cart.findIndex(
    (l) => l.slug === slug && l.finish === finish && l.size === size,
  );
  if (idx >= 0) {
    if (qty <= 0) cart.splice(idx, 1);
    else cart[idx] = { ...cart[idx], qty };
  }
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
