import { readStoreAnalyticsPages } from "@/lib/store-analytics-revenue";

export type StoreAnalyticsMoneyEvent = {
  id: string;
  event: "checkout_start" | "payment_success" | "payment_failure";
  mode: "live" | "preview";
  version_id: string | null;
  user_id: string | null;
  amount_cents: number | null;
  created_at: string;
};

/**
 * Money-path funnel rows are emitted by the server, not a browser analytics tag.
 * Use exact-count, stable-order pagination: silently capping this ledger
 * would understate checkouts and payment outcomes as the store grows.
 */
export function readStoreAnalyticsMoneyEvents(
  db: { from: (table: string) => any },
  sinceIso: string | null,
) {
  return readStoreAnalyticsPages<StoreAnalyticsMoneyEvent>(
    (from, to) => {
      let query = db
        .from("store_events")
        .select("id, event, mode, version_id, user_id, amount_cents, created_at", {
          count: "exact",
        })
        .in("event", ["checkout_start", "payment_success", "payment_failure"]);
      if (sinceIso) query = query.gte("created_at", sinceIso);
      return query
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
    },
    (event) => event.id,
  );
}
