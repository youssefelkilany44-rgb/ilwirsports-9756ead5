/**
 * Pure client-side order search for the admin Orders hub.
 *
 * Filters the already-loaded order list by a free-text query across the fields
 * an admin actually searches by: order id, customer name, email (guest_email),
 * phone, and city. Case-insensitive, whitespace-tolerant, and pure so it is
 * unit-testable without rendering the route.
 */
type SearchableOrder = {
  id?: string | null;
  user_id?: string | null;
  shipping_name?: string | null;
  guest_email?: string | null;
  shipping_phone?: string | null;
  shipping_city?: string | null;
};

export function filterOrders<T extends SearchableOrder>(orders: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return orders;
  return orders.filter((o) => {
    const haystack = [o.id, o.user_id, o.shipping_name, o.guest_email, o.shipping_phone, o.shipping_city]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}
