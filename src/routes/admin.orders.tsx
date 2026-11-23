import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { StoreMerchantNav } from "@/components/admin/StoreMerchantNav";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useRef } from "react";
import { listOrders, updateOrderStatus } from "@/lib/admin.functions";
import { PaymentModeBadge } from "@/components/admin/PaymentModeBadge";
import { requiresCompetitionReview } from "@/lib/store/order-business-domain";
import { merchantOrderPresentationKind } from "@/lib/store/merchant-order-presentation";
import { fulfilmentUrgency, sortByUrgency, lateCount } from "@/lib/order-fulfilment-sla";
import { nextOrderAction, canCancelOrder, orderWaitingReason } from "@/lib/order-status-flow";
import { filterOrders } from "@/lib/order-search";
import { applyMerchantOrderFilters, parseSavedMerchantOrderViews } from "@/lib/store/merchant-order-views";
import type { MerchantOrderCategory, MerchantOrderPaymentMode, MerchantOrderAction, SavedMerchantOrderView } from "@/lib/store/merchant-order-views";
import { AdminPager } from "@/components/admin/AdminPager";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { Receipt, Mail, ExternalLink, Truck, X, ChevronRight, Search, Volume2, VolumeX, Bell } from "lucide-react";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { toast } from "sonner";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";

export const Route = createFileRoute("/admin/orders")({ component: OrdersRoute });

function OrdersRoute() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return <><StoreMerchantNav pathname={pathname} guideTab="orders" />{pathname === "/admin/orders" ? <OrdersPage /> : <Outlet />}</>;
}

const ORDER_STATUSES = [
  "pending",
  "pending_review",
  "paid",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
  "refund_requested",
  "refunded",
  // Terminal but informative: a failed or expired payment is the difference
  // between "the customer never paid" and "the rail said no". Both were
  // previously reachable only by scrolling "all".
  "failed",
  "abandoned",
] as const;

const FILTERS = ["all", ...ORDER_STATUSES] as const;

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-500/20 text-yellow-300 ring-yellow-400/30",
  pending_review: "bg-amber-500/20 text-amber-300 ring-amber-400/30",
  paid: "bg-green-500/20 text-green-300 ring-green-400/30",
  packed: "bg-blue-500/20 text-blue-300 ring-blue-400/30",
  shipped: "bg-purple-500/20 text-purple-300 ring-purple-400/30",
  delivered: "bg-emerald-500/20 text-emerald-300 ring-emerald-400/30",
  cancelled: "bg-red-500/20 text-red-300 ring-red-400/30",
  refund_requested: "bg-orange-500/20 text-orange-300 ring-orange-400/30",
  refunded: "bg-orange-500/20 text-orange-300 ring-orange-400/30",
  failed: "bg-red-500/20 text-red-300 ring-red-400/30",
  abandoned: "bg-gray-500/20 text-gray-300 ring-gray-400/30",
};

// Statuses that sit in the owner's court — a paid order to fulfil, a review to
// clear, or a refund to action. Surfaced as a "needs action" count so the most
// important work leads the page (how Shopify/Woo foreground unfulfilled orders).
const NEEDS_ACTION = new Set(["paid", "pending_review", "refund_requested"]);

// Customer contact is email-first (Shopify/Shopee standard): the shipping phone
// stays visible as a delivery contact only, never a chat CTA. Member orders keep
// their email server-side (profiles), so a mailto is only offered for guest
// orders where guest_email is present on the row.
function mailtoLink(email?: string | null, orderId?: string) {
  if (!email) return null;
  const subject = encodeURIComponent(`ILWIR Order #${(orderId ?? "").slice(0, 8).toUpperCase()}`);
  return `mailto:${email}?subject=${subject}`;
}

function money(c: number, cur = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: cur }).format(
    (c ?? 0) / 100,
  );
}

/** T032 — a free claim is a real order with `payment_mode='free'`. */
export function orderIsFree(order: { payment_mode?: string | null } | null | undefined): boolean {
  return String(order?.payment_mode ?? "").trim().toLowerCase() === "free";
}

/**
 * T032 — the "Free" chip. A free claim is a real, fulfilled order (it must not
 * read as a test/unverified order), but it moved no money, so it is labelled
 * distinctly from a live paid order.
 */
export function OrderFreeChip({
  order,
}: {
  order: { payment_mode?: string | null } | null | undefined;
}) {
  if (!orderIsFree(order)) return null;
  return (
    <span
      data-testid="order-free-chip"
      title="Free claim — no payment was taken."
      className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-100 ring-1 ring-emerald-400/40"
    >
      Free
    </span>
  );
}

const ORDERS_PAGE_SIZE = 50;

function OrdersPage() {
  const [status, setStatus] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [category, setCategory] = useState<MerchantOrderCategory>("all");
  const [paymentModeFilter, setPaymentModeFilter] = useState<MerchantOrderPaymentMode>("all");
  const [actionFilter, setActionFilter] = useState<MerchantOrderAction>("all");
  const [savedViews, setSavedViews] = useState<SavedMerchantOrderView[]>([]);
  const [saveViewName, setSaveViewName] = useState("");
  const list = useServerFn(listOrders);

  useEffect(() => {
    try {
      setSavedViews(parseSavedMerchantOrderViews(window.localStorage.getItem("ilwir-merchant-order-views-v1")));
    } catch {
      // Preference storage may be denied; order reads must still work.
    }
  }, []);

  function applySavedView(view: SavedMerchantOrderView) {
    setStatus(view.status);
    setCategory(view.category);
    setPaymentModeFilter(view.paymentMode);
    setActionFilter(view.action);
    setOffset(0);
    setQuery("");
  }

  function saveCurrentView() {
    const name = saveViewName.trim().slice(0, 40);
    if (!name) return;
    const view: SavedMerchantOrderView = {
      id: "saved-" + Date.now().toString(36),
      name, status, category, paymentMode: paymentModeFilter, action: actionFilter,
    };
    const next = [...savedViews.filter((item) => item.name !== name), view].slice(-10);
    setSavedViews(next);
    try {
      window.localStorage.setItem("ilwir-merchant-order-views-v1", JSON.stringify(next));
      toast.success("Order view saved on this device");
    } catch {
      toast.warning("View applied, but browser storage is unavailable");
    }
    setSaveViewName("");
  }

  function removeSavedView(id: string) {
    const next = savedViews.filter((item) => item.id !== id);
    setSavedViews(next);
    try {
      window.localStorage.setItem("ilwir-merchant-order-views-v1", JSON.stringify(next));
    } catch {
      toast.warning("Could not persist saved view changes");
    }
  }

  const [newOrdersCount, setNewOrdersCount] = useState(0);
  const [newRowIds, setNewRowIds] = useState<Set<string>>(new Set());
  const [isMuted, setIsMuted] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("ilwir_admin_orders_muted") === "true";
    }
    return false;
  });
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  const userInteractedRef = useRef(false);

  useEffect(() => {
    const onInteract = () => {
      userInteractedRef.current = true;
    };
    window.addEventListener("pointerdown", onInteract, { once: true });
    window.addEventListener("keydown", onInteract, { once: true });
    return () => {
      window.removeEventListener("pointerdown", onInteract);
      window.removeEventListener("keydown", onInteract);
    };
  }, []);

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (typeof window !== "undefined") {
        localStorage.setItem("ilwir_admin_orders_muted", String(next));
      }
      toast.info(next ? "New order alert sound muted" : "New order alert sound enabled");
      return next;
    });
  };

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function playDing() {
    if (isMutedRef.current) return;
    if (!userInteractedRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        void ctx.close().catch(() => {});
      };
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.35);
    } catch (e) {
      console.warn("[admin-orders.audio] ding failed", e);
    }
  }

  // Update document title badge: (n) new
  useEffect(() => {
    const baseTitle = "Orders · ILWIR Admin";
    if (newOrdersCount > 0) {
      document.title = `(${newOrdersCount}) new ${baseTitle}`;
    } else {
      document.title = baseTitle;
    }
  }, [newOrdersCount]);

  // 021 T030: one page per request. The total and the status counts are exact server values for the filter.
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-orders", status, offset],
    queryFn: () =>
      list({ data: { ...(status === "all" ? {} : { status }), offset, limit: ORDERS_PAGE_SIZE } }),
  });

  const qc = useQueryClient();

  useEffect(() => {
    const cleanup = createSafeChannel(
      "admin:orders",
      (ch) =>
        ch
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "orders" },
            (payload) => {
              const newRow = payload.new as any;
              if (newRow?.id) {
                setNewRowIds((prev) => new Set([...prev, newRow.id]));
                setNewOrdersCount((c) => c + 1);
                playDing();
                setTimeout(() => {
                  setNewRowIds((prev) => {
                    const next = new Set(prev);
                    next.delete(newRow.id);
                    return next;
                  });
                }, 1200);
              }
              void qc.invalidateQueries({ queryKey: ["admin-orders"] });
            },
          )
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "orders" },
            () => {
              void qc.invalidateQueries({ queryKey: ["admin-orders"] });
            },
          ),
      (channelStatus) => {
        if (channelStatus === "SUBSCRIBED") void qc.invalidateQueries({ queryKey: ["admin-orders"] });
      },
    );
    return cleanup;
  }, [qc]);
  const update = useServerFn(updateOrderStatus);
  const [shipFor, setShipFor] = useState<string | null>(null);
  const [courier, setCourier] = useState("");
  const [tracking, setTracking] = useState("");
  const mutation = useMutation({
    mutationFn: (vars: { id: string; status: string; tracking_number?: string; notes?: string }) =>
      update({ data: vars }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-orders"] }),
    onError: (e: any) => toast.error(e?.message ?? "Could not update order status"),
  });

  // Advance one step. Ship transitions open the tracking modal first; the server
  // (updateOrderStatus) is the authority for audit + customer notify/email.
  function advance(o: any) {
    if (requiresCompetitionReview(o)) {
      toast.error("Competition entitlements do not have parcel fulfillment actions.");
      return;
    }
    const action = nextOrderAction(o.status);
    if (!action) return;
    if (action.needsTracking) {
      setCourier("");
      setTracking("");
      setShipFor(o.id);
      return;
    }
    mutation.mutate({ id: o.id, status: action.next });
  }
  function confirmShip() {
    if (!shipFor || !tracking.trim()) return;
    mutation.mutate({
      id: shipFor,
      status: "shipped",
      tracking_number: tracking.trim(),
      notes: courier.trim() ? `Courier: ${courier.trim()}` : undefined,
    });
    setShipFor(null);
  }
  function cancelOrder(o: any) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Cancel order #${o.id.slice(0, 8).toUpperCase()}? The customer is notified.`)
    ) {
      return;
    }
    mutation.mutate({ id: o.id, status: "cancelled" });
  }

  // Late-then-due-soon first, the way Shopee's "To Ship" tab surfaces work.
  // A flat newest-first list buries the order that has been waiting a week.
  // The urgency order and the search apply to the rows on this page; the page is newest-first from the server.
  const pageRows = (data?.rows ?? []) as any[];
  const matching = applyMerchantOrderFilters(filterOrders(pageRows, query), {
    category, paymentMode: paymentModeFilter, action: actionFilter,
  });
  // Keep competition receipts visible for audit but below merchandise in the dispatch queue.
  const shown = [
    ...sortByUrgency(matching.filter((o: any) => merchantOrderPresentationKind(o) === "physical")),
    ...matching.filter((o: any) => merchantOrderPresentationKind(o) !== "physical"),
  ];
  const statusCounts = (data?.status_counts ?? {}) as Record<string, number>;
  const total = data?.total ?? 0;
  // T032: free claims are real orders but not revenue — count them in the list
  // and the status counts, exclude their (zero) cents from the money figure.
  const shownRevenue = shown
    .filter((o: any) => !orderIsFree(o))
    .reduce((s: number, o: any) => s + (o.total_cents ?? 0), 0);
  const merchandiseRows = shown.filter((o: any) => merchantOrderPresentationKind(o) === "physical");
  const needsAction = merchandiseRows.filter((o: any) => NEEDS_ACTION.has(o.status)).length;
  const late = lateCount(merchandiseRows);
  const driftCount = shown.filter((o: any) => Boolean(o.has_refund_drift)).length;

  return (
    <div className="p-6 md:p-10">
      {/* Merchant navigation and accessible section guidance are provided by OrdersRoute. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Receipt className="h-6 w-6 text-emerald-300" />
          <h1 className="font-display text-3xl font-bold text-foreground">Orders</h1>
          {newOrdersCount > 0 && (
            <button
              type="button"
              onClick={() => setNewOrdersCount(0)}
              title="Click to clear new count"
              className={`min-h-11 rounded-full bg-emerald-500 px-3 py-1 text-xs font-bold tabular-nums text-black ring-2 ring-emerald-400/50 hover:bg-emerald-400 ${
                prefersReducedMotion ? "" : "animate-pulse"
              }`}
            >
              ({newOrdersCount}) new
            </button>
          )}
        </div>
        <button
          onClick={toggleMute}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
          title={isMuted ? "Unmute new order chime" : "Mute new order chime"}
        >
          {isMuted ? (
            <VolumeX className="h-4 w-4 text-zinc-400" />
          ) : (
            <Volume2 className="h-4 w-4 text-emerald-400" />
          )}
          <span>{isMuted ? "Sound Muted" : "Alert Ding On"}</span>
        </button>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {FILTERS.map((s) => (
          <button
            key={s}
            onClick={() => {
              setStatus(s);
              setOffset(0);
            }}
            className={`rounded-full px-3 py-1.5 text-[11px] uppercase tracking-wider ${
              status === s
                ? "bg-emerald-500/20 text-foreground ring-1 ring-emerald-400/40"
                : "bg-card text-muted-foreground ring-1 ring-emerald-900/40"
            }`}
          >
            {s}
            {s !== "all" && statusCounts[s] ? ` (${statusCounts[s]})` : ""}
          </button>
        ))}
      </div>

      <section aria-label="Order views and refinements" className="mt-4 rounded-xl border border-border bg-card p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Saved views</h2>
          <span className="text-[11px] text-muted-foreground">Preferences stored on this device</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setStatus("all");
              setCategory("all");
              setPaymentModeFilter("all");
              setActionFilter("all");
              setOffset(0);
              setQuery("");
            }}
            className="min-h-11 rounded-lg border border-border px-3 text-xs text-foreground hover:border-emerald-400/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
          >
            All orders
          </button>
          {savedViews.map((view) => (
            <div key={view.id} className="inline-flex min-h-11 items-center rounded-lg border border-border">
              <button
                type="button"
                onClick={() => applySavedView(view)}
                className="min-h-11 rounded-l-lg px-3 text-xs text-foreground hover:bg-emerald-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
              >
                {view.name}
              </button>
              <button
                type="button"
                onClick={() => removeSavedView(view.id)}
                aria-label={`Delete saved view ${view.name}`}
                className="min-h-11 min-w-11 rounded-r-lg border-l border-border text-xs text-muted-foreground hover:bg-rose-500/10 hover:text-rose-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
              >
                <X aria-hidden="true" className="mx-auto h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-muted-foreground">
            Category
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as MerchantOrderCategory)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="all">All categories</option>
              <option value="store_product">Product orders</option>
              <option value="competition">Competitions</option>
              <option value="mixed">Mixed baskets · review</option>
              <option value="unclassified">Unclassified history</option>
            </select>
          </label>
          <label className="text-xs text-muted-foreground">
            Payment mode
            <select
              value={paymentModeFilter}
              onChange={(event) => setPaymentModeFilter(event.target.value as MerchantOrderPaymentMode)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="all">All payment modes</option>
              <option value="live">Live</option>
              <option value="sandbox">Sandbox / test</option>
              <option value="free">Approved free</option>
              <option value="unknown">Unspecified</option>
            </select>
          </label>
          <label className="text-xs text-muted-foreground">
            Required review
            <select
              value={actionFilter}
              onChange={(event) => setActionFilter(event.target.value as MerchantOrderAction)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="all">All actions</option>
              <option value="payment_review">Payment review</option>
              <option value="refund_review">Refund review</option>
              <option value="parcel_review">Product dispatch candidates</option>
            </select>
          </label>
        </div>
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            saveCurrentView();
          }}
        >
          <input
            type="text"
            maxLength={40}
            value={saveViewName}
            onChange={(event) => setSaveViewName(event.target.value)}
            placeholder="Name these filters"
            aria-label="Name these order filters"
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground sm:max-w-xs"
          />
          <button
            type="submit"
            disabled={!saveViewName.trim()}
            className="min-h-11 rounded-lg border border-emerald-500/40 px-4 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save this view
          </button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground">
          Category, payment and action filters refine the {pageRows.length} loaded rows on this server page;
          they are not a search across all {total} orders. Status tabs above are server-wide.
          Provider, fulfilment and date-range server filters require the Agent 1 query contract.
        </p>
      </section>

      <div className="relative mt-3 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search order ID, name, email, phone, city…"
          aria-label="Search orders"
          className="w-full rounded-full bg-card py-2 pl-9 pr-3 text-sm text-foreground ring-1 ring-emerald-900/50 placeholder:text-muted-foreground focus:outline-none focus:ring-emerald-400/40"
        />
      </div>

      {!isLoading && shown.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-border bg-card px-5 py-3 text-sm">
          <span className="text-foreground">
            <b className="font-semibold">{total}</b>{" "}
            {status === "all" ? "orders" : `${status} orders`}
          </span>
          <span className="text-muted-foreground">
            Listed order totals on this page (includes test/pending; not captured revenue):
            <b className="text-foreground"> {money(shownRevenue)}</b>
          </span>
          {needsAction > 0 && (
            <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/30">
              {needsAction} need{needsAction === 1 ? "s" : ""} action on this page
            </span>
          )}
          {late > 0 && (
            <span className="rounded-full bg-red-500/20 px-3 py-1 text-xs font-semibold text-red-100 ring-1 ring-red-400/40">
              {late} past dispatch deadline on this page
            </span>
          )}
          {driftCount > 0 && (
            <span className="rounded-full bg-purple-500/20 px-3 py-1 text-xs font-semibold text-purple-200 ring-1 ring-purple-400/40">
              {driftCount} refund drift on this page
            </span>
          )}
        </div>
      )}

      {data && (
        <AdminPager
          offset={offset}
          limit={ORDERS_PAGE_SIZE}
          total={total}
          rowCount={pageRows.length}
          onPage={setOffset}
        />
      )}

      <div className="mt-6">
        <StoreAdminSurfaceState
          surfaceId="admin-orders"
          surfaceName="Orders"
          isLoading={isLoading}
          error={error}
          isEmpty={shown.length === 0}
          emptyTitle={
            query.trim()
              ? `No orders match “${query.trim()}”.`
              : status === "all"
                ? "No orders yet."
                : `No ${status} orders.`
          }
          emptyMessage={
            query.trim()
              ? "Try a different name, email, city, or order ID."
              : status === "all"
                ? "New paid orders land here instantly — you'll also get a push and an email the moment one comes in."
                : "Nothing in this status right now. Try another filter above."
          }
          emptyIcon={<Receipt className="mx-auto h-8 w-8 text-emerald-300/40" />}
          onRetry={() => refetch()}
        >
          <div className="space-y-3">
            {shown.map((o: any) => {
              const physicalOrder = merchantOrderPresentationKind(o) === "physical";
              const action = physicalOrder ? nextOrderAction(o.status) : null;
              const isNew = newRowIds.has(o.id);
              return (
                <div
                  key={o.id}
                  className={`rounded-2xl border p-4 sm:p-5 transition-all ${
                    isNew
                      ? prefersReducedMotion
                        ? "border-emerald-400 bg-emerald-500/10 ring-1 ring-emerald-400"
                        : "border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400/80 animate-pulse duration-1000"
                      : "border-border bg-card hover:border-emerald-500/30"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {isNew && (
                          <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-black">
                            New
                          </span>
                        )}
                        <a
                          href={`/admin/orders/${o.id}`}
                          className="font-display text-sm uppercase tracking-widest text-muted-foreground/80 hover:text-foreground"
                        >
                          #{o.id.slice(0, 8)}
                        </a>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ring-1 ${STATUS_COLORS[o.status] ?? "bg-gray-500/20 text-gray-300 ring-gray-400/30"}`}
                        >
                          {o.status}
                        </span>
                        <PaymentModeBadge order={o} />
                        <OrderFreeChip order={o} />
                        {o.business_domain === "store_product" && o.product_kind_resolution !== "verified" && (
                          <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200"
                            title="Product variants could not all be verified; parcel controls are disabled until the order is reviewed.">
                            Product types unverified
                          </span>
                        )}
                        {requiresCompetitionReview(o) && (
                          <span data-testid="competition-entitlement-badge" className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200">
                            {o.business_domain === "mixed"
                              ? "Mixed competition basket"
                              : o.order_entitlements?.some((ent: any) => ent.kind === "flex_entry")
                                ? "Flex League entitlement" : "Competition entitlement"}
                          </span>
                        )}
                        {o.has_refund_drift && (
                          <span
                            title={
                              o.refund_drift_message ||
                              "Refund drift detected between ledger and payment row"
                            }
                            className="rounded-full bg-purple-500/20 px-2 py-0.5 text-[10px] uppercase tracking-wider text-purple-200 ring-1 ring-purple-400/40"
                          >
                            Refund Drift
                          </span>
                        )}
                        {(() => {
                          if (o.status === "pending" || o.reservation_expires_at) {
                            if (o.reservation_released) {
                              return (
                                <span
                                  title="Hold released"
                                  className="rounded-full bg-zinc-500/20 px-2 py-0.5 text-[10px] uppercase tracking-wider text-zinc-300 ring-1 ring-zinc-400/30"
                                >
                                  Hold released
                                </span>
                              );
                            }
                            if (o.reservation_expires_at) {
                              const diff =
                                new Date(o.reservation_expires_at).getTime() - Date.now();
                              const expired = diff <= 0;
                              const mins = Math.max(0, Math.floor(diff / 60000));
                              return (
                                <span
                                  title={
                                    expired
                                      ? "Hold expired — pending release"
                                      : `Hold active: ${mins}m remaining`
                                  }
                                  className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ring-1 ${
                                    expired
                                      ? "bg-amber-500/20 text-amber-200 ring-amber-400/40"
                                      : "bg-emerald-500/20 text-muted-foreground ring-emerald-400/40"
                                  }`}
                                >
                                  {expired ? "Hold expired" : `Hold ${mins}m`}
                                </span>
                              );
                            }
                          }
                          return null;
                        })()}
                        {(() => {
                          if (!physicalOrder) return null;
                          const u = fulfilmentUrgency(o);
                          if (!u.badge) return null;
                          return (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ring-1 ${u.badge}`}
                            >
                              {u.label}
                            </span>
                          );
                        })()}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {new Date(o.created_at).toLocaleString()} ·{" "}
                        {money(o.total_cents, o.currency)}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <AvatarTier
                          userId={o.user_id}
                          avatarUrl={o.customer_avatar_url}
                          displayName={o.customer_name ?? o.shipping_name ?? "Customer"}
                          tier={asDisplayTier(o.customer_tier)}
                          size={28}
                          noOpen
                        />
                        <span className="text-sm text-foreground/80">
                          {o.shipping_name} · {o.shipping_phone}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {[
                          o.shipping_address,
                          o.shipping_city,
                          o.shipping_postcode,
                          o.shipping_country,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                      <ul className="mt-3 space-y-1 text-xs text-foreground/70">
                        {requiresCompetitionReview(o) && (
                          <li className="text-amber-200">No merchandise to ship — competition access is handled separately</li>
                        )}
                        {(o.order_items ?? []).map((it: any) => (
                          <li key={it.id}>
                            {it.quantity}× {it.product_title}
                            {it.variant_label ? ` (${it.variant_label})` : ""} —{" "}
                            {money(it.unit_price_cents * it.quantity, o.currency)}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <a
                        href={`/admin/orders/${o.id}`}
                        aria-label={`Open order ${o.id.slice(0, 8)}`}
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                      >
                        View <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      {mailtoLink(o.guest_email, o.id) && (
                        <a
                          href={mailtoLink(o.guest_email, o.id) as string}
                          aria-label={`Email ${o.shipping_name ?? "customer"} about order ${o.id.slice(0, 8)}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/20"
                        >
                          <Mail className="h-3.5 w-3.5" /> Email buyer
                        </a>
                      )}
                      {action && (
                        <button
                          onClick={() => advance(o)}
                          disabled={mutation.isPending}
                          className="rounded-full bg-emerald-500/20 px-4 py-1.5 text-xs font-semibold text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/30 disabled:opacity-50"
                        >
                          {mutation.isPending ? "Updating…" : action.label}
                        </button>
                      )}
                      {physicalOrder && orderWaitingReason(o.status) && (
                        <span className="text-[11px] text-muted-foreground">
                          {orderWaitingReason(o.status)}
                        </span>
                      )}
                      {physicalOrder && canCancelOrder(o.status) && (
                        <button
                          onClick={() => cancelOrder(o)}
                          disabled={mutation.isPending}
                          className="inline-flex items-center gap-1 text-[11px] text-red-300/70 hover:text-red-200 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </StoreAdminSurfaceState>
      </div>

      {shipFor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-card p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Ship order"
        >
          <div className="w-full max-w-sm rounded-2xl border border-border bg-zinc-950 p-6">
            <div className="flex items-center gap-2">
              <Truck className="h-5 w-5 text-emerald-300" />
              <h2 className="font-display text-lg text-foreground">
                Ship order #{shipFor.slice(0, 8).toUpperCase()}
              </h2>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              The customer gets an email and push with the tracking number.
            </p>
            <label className="mt-4 block text-xs uppercase tracking-wider text-muted-foreground">
              Courier
            </label>
            <input
              value={courier}
              onChange={(e) => setCourier(e.target.value)}
              placeholder="e.g. J&T, Pos Laju"
              className="mt-1 w-full rounded-lg bg-card px-3 py-2 text-sm text-foreground ring-1 ring-emerald-900/50 focus:ring-emerald-400/40 focus:outline-none"
            />
            <label className="mt-3 block text-xs uppercase tracking-wider text-muted-foreground">
              Tracking number
            </label>
            <input
              value={tracking}
              onChange={(e) => setTracking(e.target.value)}
              placeholder="Tracking #"
              className="mt-1 w-full rounded-lg bg-card px-3 py-2 text-sm text-foreground ring-1 ring-emerald-900/50 focus:ring-emerald-400/40 focus:outline-none"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShipFor(null)}
                className="rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!tracking.trim() || mutation.isPending}
                onClick={confirmShip}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/25 px-3 py-1.5 text-xs font-semibold text-foreground ring-1 ring-emerald-400/40 hover:bg-emerald-500/35 disabled:opacity-50"
              >
                <Truck className="h-3.5 w-3.5" /> Mark shipped
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
