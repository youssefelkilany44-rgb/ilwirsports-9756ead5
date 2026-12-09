// LES guest orders: device-saved references (les_guest_orders_v1) so guests
// can return to "My Orders" without an account. Server-side lookup and
// receipt reads live in orders.server.ts / the LES RPCs.
export type LesGuestOrderRef = {
  order_id: string;
  guest_token: string;
  ref: string;
  created_at: string;
};

const KEY = "les_guest_orders_v1";

export function readLesGuestOrders(): LesGuestOrderRef[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is LesGuestOrderRef =>
        r && typeof r.order_id === "string" && typeof r.guest_token === "string" && typeof r.ref === "string",
    );
  } catch {
    return [];
  }
}

export function saveLesGuestOrder(ref: LesGuestOrderRef): LesGuestOrderRef[] {
  const orders = readLesGuestOrders().filter((r) => r.order_id !== ref.order_id);
  orders.unshift(ref);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(orders.slice(0, 20)));
    } catch {
      // ignore
    }
  }
  return orders.slice(0, 20);
}
