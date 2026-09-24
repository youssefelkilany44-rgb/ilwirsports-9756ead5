import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Package, ArrowRight, X } from "lucide-react";
import { getMyOrders } from "@/lib/orders.functions";
import { withAuthFallbackArray } from "@/lib/query-client";
import { useAuth } from "@/lib/auth";

// Statuses worth nudging a shopper about — an order that's still in motion.
// Terminal states (delivered/cancelled/refunded) don't need a "track" prompt.
const ACTIVE = new Set(["pending", "pending_review", "paid", "packed", "shipped"]);
const DISMISS_KEY = "ilwir.store.orderNudge.dismissed";

function readDismissed(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

/**
 * Discreet, dismissible "you have an order in motion" card for the store home.
 * Reads the shopper's own orders (auth-aware — guests get an empty array and
 * the card simply never renders) and surfaces the most recent active one with
 * a Track Order CTA. Dismissal is remembered per-order in localStorage so it
 * stays out of the way once acknowledged, but returns for a new order.
 */
export function ActiveOrderNudge() {
  const { user } = useAuth();
  const fn = useServerFn(getMyOrders);
  const [dismissed, setDismissed] = useState<string | null>(() => readDismissed());

  const { data } = useQuery({
    queryKey: ["my-orders", "store-nudge"],
    queryFn: withAuthFallbackArray<any>(() => fn() as any),
    // getMyOrders is auth-gated; guests never fire it (avoids a pointless
    // 401 round-trip and the non-array error payload that came back with it).
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const active = useMemo(() => {
    // Defensive: getMyOrders can resolve to a non-array error payload for an
    // unauthenticated/expired session; `?? []` only guards null/undefined, so
    // narrow to a real array before calling .find() (TestSprite guest crash).
    if (!Array.isArray(data)) return null;
    return data.find((o) => Boolean(o && typeof o === "object" && ACTIVE.has(o.status))) ?? null;
  }, [data]);

  if (!active || dismissed === active.id) return null;

  const label = String(active.status ?? "").replace("_", " ");

  return (
    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-gold/25 bg-gold/[0.06] px-4 py-3 backdrop-blur-md">
      <div className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-gold/15 text-gold">
        <Package className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-sm font-semibold text-pearl">
          Order #{String(active.id).slice(0, 8)} · {label}
        </p>
        <p className="truncate text-[11px] text-mist">You have an order in motion.</p>
      </div>
      <Link
        to="/orders"
        className="inline-flex min-h-11 flex-shrink-0 items-center gap-1 rounded-full bg-gradient-gold px-3 py-1.5 font-display text-[11px] font-bold uppercase tracking-[0.15em] text-onyx"
      >
        Track order
        <ArrowRight className="h-3 w-3" />
      </Link>
      <button
        type="button"
        aria-label="Dismiss order reminder"
        onClick={() => {
          try {
            window.localStorage.setItem(DISMISS_KEY, active.id);
          } catch {
            /* ignore quota/private-mode errors */
          }
          setDismissed(active.id);
        }}
        className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full text-mist transition hover:text-pearl"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
