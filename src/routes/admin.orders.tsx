import { requireOrderWriteAck } from "@/lib/store/order-write-ack";
import { FreeClaimSummary } from "@/components/admin/FreeClaimSummary";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { merchantOrderPrimaryAction, MERCHANT_ATTENTION_STATUSES } from "@/lib/store/merchant-work-queue";
import { useMerchantStoreShortcut } from "@/hooks/use-merchant-store-shortcut";
import { StoreMerchantNav } from "@/components/admin/StoreMerchantNav";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useRef } from "react";
import { updateOrderStatus } from "@/lib/admin.functions";
import { isOrderStatus, type OrderStatus } from "@/lib/order-transitions";
import { orderIsFree } from "@/lib/store/order-free";
import type { Database } from "@/integrations/supabase/types";
import { listMerchantOrdersFiltered } from "@/lib/store/merchant-orders-query.functions";
import { PaymentModeBadge } from "@/components/admin/PaymentModeBadge";
import { AdminOrderStatusTrack } from "@/components/admin/AdminOrderStatusTrack";
import { invalidateAdminCommerceQueries } from "@/lib/admin-realtime-invalidate";
import { requiresCompetitionReview } from "@/lib/store/order-business-domain";
import { merchantOrderPresentationKind, MERCHANT_ORDER_KIND_COPY } from "@/lib/store/merchant-order-presentation";
import { fulfilmentUrgency, sortByUrgency, lateCount } from "@/lib/order-fulfilment-sla";
import { nextOrderAction, canCancelOrder, orderWaitingReason } from "@/lib/order-status-flow";
import { parseSavedMerchantOrderViews } from "@/lib/store/merchant-order-views";
import type {
  MerchantOrderCategory,
  MerchantOrderPaymentMode,
  MerchantOrderAction,
  SavedMerchantOrderView,
} from "@/lib/store/merchant-order-views";
import { AdminPager } from "@/components/admin/AdminPager";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import {
  Receipt,
  Mail,
  ExternalLink,
  Truck,
  X,
  ChevronRight,
  Search,
  Volume2,
  VolumeX,
  Bell,
} from "lucide-react";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { toast } from "sonner";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { orderStatusLabel } from "@/lib/payment-mode";

export const Route = createFileRoute("/admin/orders")({ component: OrdersRoute });

function OrdersRoute() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <>
      <StoreMerchantNav pathname={pathname} guideTab="orders" />
      {pathname === "/admin/orders" ? <OrdersPage /> : <Outlet />}
    </>
  );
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
const NEEDS_ACTION = new Set<string>(MERCHANT_ATTENTION_STATUSES);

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

type AdminOrderRow = Database["public"]["Tables"]["orders"]["Row"] & {
  order_items: Database["public"]["Tables"]["order_items"]["Row"][];
  order_entitlements: { id: string; kind: string; state: string }[];
  business_domain?: string;
  entitlement_only?: boolean;
  product_kind_resolution?: "verified" | "partial" | "unavailable";
  customer_tier?: string | null;
  customer_avatar_url?: string | null;
  customer_name?: string | null;
  has_refund_drift?: boolean;
  refund_drift_message?: string;
};

const ORDERS_PAGE_SIZE = 50;

function OrdersPage() {
  const { merchantMode, count: storeWorkCount } = useMerchantStoreShortcut();
  const [status, setStatus] = useState<"all" | OrderStatus>("all");
  const [query, setQuery] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [throughDate, setThroughDate] = useState("");
  const [offset, setOffset] = useState(0);
  const [category, setCategory] = useState<MerchantOrderCategory>("all");
  const [storeFilter, setStoreFilter] = useState<"all" | "ilwir">("all");
  const [paymentModeFilter, setPaymentModeFilter] = useState<MerchantOrderPaymentMode>("all");
  const [actionFilter, setActionFilter] = useState<MerchantOrderAction>("all");
  const [savedViews, setSavedViews] = useState<SavedMerchantOrderView[]>([]);
  const [saveViewName, setSaveViewName] = useState("");
  const list = useServerFn(listMerchantOrdersFiltered);

  useEffect(() => {
    try {
      setSavedViews(
        parseSavedMerchantOrderViews(window.localStorage.getItem("ilwir-merchant-order-views-v1")),
      );
    } catch {
      // Preference storage may be denied; order reads must still work.
    }
  }, []);

  function applySavedView(view: SavedMerchantOrderView) {
    setStatus(isOrderStatus(view.status) ? view.status : "all");
    setCategory(view.category);
    setPaymentModeFilter(view.paymentMode);
    setActionFilter(view.action);
    setOffset(0);
    setQuery("");
    setSubmittedSearch("");
    setFromDate(view.fromDate ?? "");
    setThroughDate(view.throughDate ?? "");
  }

  function saveCurrentView() {
    const name = saveViewName.trim().slice(0, 40);
    if (!name) return;
    const view: SavedMerchantOrderView = {
      id: "saved-" + Date.now().toString(36),
      name,
      status,
      category,
      paymentMode: paymentModeFilter,
      action: actionFilter,
      ...(fromDate ? { fromDate } : {}),
      ...(throughDate ? { throughDate } : {}),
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

  const [sortBy, setSortBy] = useState<"recent_activity" | "newest_placed" | "urgent_live_dispatch">(
    "recent_activity",
  );
  const [excludeSandbox, setExcludeSandbox] = useState(false);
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
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function playDing() {
    if (isMutedRef.current) return;
    if (!userInteractedRef.current) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
  // Query-string changes are debounced before making a dataset-wide server
  // read. The backend filters BEFORE paging and returns an exact total.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSubmittedSearch(query.trim());
      setOffset(0);
    }, 400);
    return () => window.clearTimeout(handle);
  }, [query]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [
      "admin-orders",
      status,
      category,
      paymentModeFilter,
      actionFilter,
      sortBy,
      excludeSandbox,
      submittedSearch,
      fromDate,
      throughDate,
      storeFilter,
      offset,
    ],
    queryFn: () =>
      list({
        data: {
          ...(status === "all" ? {} : { status }),
          category,
          paymentMode: paymentModeFilter,
          action: actionFilter,
          sortBy,
          excludeSandbox,
          search: submittedSearch,
          ...(fromDate ? { fromDate } : {}),
          ...(throughDate ? { throughDate } : {}),
          ...(storeFilter === "all" ? {} : { storeSlug: storeFilter }),
          offset,
          limit: ORDERS_PAGE_SIZE,
        },
      }),
    throwOnError: false,
  });

  const qc = useQueryClient();

  useEffect(() => {
    const highlightRow = (orderId: string) => {
      setNewRowIds((prev) => new Set([...prev, orderId]));
      setTimeout(() => {
        setNewRowIds((prev) => {
          const next = new Set(prev);
          next.delete(orderId);
          return next;
        });
      }, 2400);
    };

    const cleanup = createSafeChannel(
      "admin:orders",
      (ch) =>
        ch
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "orders" },
            (payload) => {
              const row = payload.new as { id?: unknown; status?: unknown; payment_mode?: unknown };
              const newOrderId = row?.id;
              const isSandbox = String(row?.payment_mode ?? "").toLowerCase() === "sandbox";
              const rowStatus = String(row?.status ?? "").toLowerCase();
              if (typeof newOrderId === "string" && newOrderId.length > 0) {
                highlightRow(newOrderId);
                setNewOrdersCount((c) => c + 1);
                if (!isSandbox && (rowStatus === "paid" || rowStatus === "pending_review")) {
                  playDing();
                  toast.success(
                    `New live order #${newOrderId.slice(0, 8).toUpperCase()} (${rowStatus.replace("_", " ")})`,
                  );
                }
              }
              void qc.invalidateQueries({ queryKey: ["admin-orders"] });
            },
          )
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "orders" },
            (payload) => {
              const row = payload.new as { id?: unknown; status?: unknown; payment_mode?: unknown };
              const oldRow = payload.old as { status?: unknown } | null;
              const orderId = row?.id;
              const nextStatus = String(row?.status ?? "").toLowerCase();
              const prevStatus = String(oldRow?.status ?? "").toLowerCase();
              const isSandbox = String(row?.payment_mode ?? "").toLowerCase() === "sandbox";
              if (typeof orderId === "string" && orderId.length > 0) {
                highlightRow(orderId);
                if (nextStatus && nextStatus !== prevStatus) {
                  if (!isSandbox && (nextStatus === "paid" || nextStatus === "pending_review")) {
                    playDing();
                    toast.success(
                      `Order #${orderId.slice(0, 8).toUpperCase()} → ${nextStatus.replace("_", " ")}`,
                    );
                  } else {
                    toast.info(
                      `Order #${orderId.slice(0, 8).toUpperCase()} → ${nextStatus.replace("_", " ")}`,
                    );
                  }
                }
              }
              void qc.invalidateQueries({ queryKey: ["admin-orders"] });
            },
          ),
      (channelStatus) => {
        if (channelStatus === "SUBSCRIBED")
          void qc.invalidateQueries({ queryKey: ["admin-orders"] });
      },
    );
    return cleanup;
  }, [qc]);
  const update = useServerFn(updateOrderStatus);
  const [shipFor, setShipFor] = useState<string | null>(null);
  const [courier, setCourier] = useState("");
  const [tracking, setTracking] = useState("");
  const mutation = useMutation({
    mutationFn: async (vars: { id: string; status: string; tracking_number?: string; notes?: string }) =>
      requireOrderWriteAck(await update({ data: vars })),
    onSuccess: (_result, variables) => {
      void qc.invalidateQueries({ queryKey: ["admin-orders"] });
      if (variables.status === "shipped") {
        setShipFor(null);
        setCourier("");
        setTracking("");
      }
      toast.success("Order status updated");
    },
    onError: (e: unknown) =>
      toast.error(
        e instanceof Error && e.message.includes("PAID_ORDER_REQUIRES_REFUND_FLOW")
          ? "A paid order can't be cancelled here. Open the order and use Refund. For a free claim, use Revoke under Digital downloads."
          : e instanceof Error ? e.message : "Could not update order status",
      ),
  });

  // Advance one step. Ship transitions open the tracking modal first; the server
  // (updateOrderStatus) is the authority for audit + customer notify/email.
  function advance(o: AdminOrderRow) {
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
  }
  function cancelOrder(o: AdminOrderRow) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Cancel order #${o.id.slice(0, 8).toUpperCase()}? ${o.user_id ? "The customer is notified." : "This is a guest order, so no notice is sent. Email them yourself."}`)
    ) {
      return;
    }
    mutation.mutate({ id: o.id, status: "cancelled" });
  }

  // Only the server may determine which rows match the entire dataset.
  // Unify all product kinds chronologically by default so digital/XP orders
  // never sink below older physical orders; urgent dispatch is opt-in.
  const pageRows = (data?.rows ?? []) as AdminOrderRow[];
  const matching = pageRows;
  const shown = sortBy === "urgent_live_dispatch" ? sortByUrgency(matching) : matching;
  const statusCounts = (data?.status_counts ?? {}) as Record<string, number>;
  const total = data?.total ?? 0;
  // T032: free claims are real orders but not revenue — count them in the list
  // and the status counts, exclude their (zero) cents from the money figure.
  const listedTotalsByCurrency = new Map<string, number>();
  for (const o of shown) {
    if (orderIsFree(o)) continue;
    if (
      !Number.isSafeInteger(o.total_cents) ||
      o.total_cents < 0 ||
      typeof o.currency !== "string" ||
      !/^[A-Z]{3}$/.test(o.currency)
    )
      continue;
    listedTotalsByCurrency.set(
      o.currency,
      (listedTotalsByCurrency.get(o.currency) ?? 0) + o.total_cents,
    );
  }
  const merchandiseRows = shown.filter(
    (o: AdminOrderRow) => merchantOrderPresentationKind(o) === "physical",
  );
  const needsAction = merchandiseRows.filter((o: AdminOrderRow) =>
    NEEDS_ACTION.has(o.status),
  ).length;
  const late = lateCount(merchandiseRows);
  const driftCount = shown.filter((o: AdminOrderRow) => Boolean(o.has_refund_drift)).length;

  return (
    <div className="p-4 sm:p-6 md:p-10">
      {/* Merchant navigation and accessible section guidance are provided by OrdersRoute. */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold">ILWIR Merchant</p>
        <Link to="/orders" className="inline-flex min-h-11 items-center rounded-xl border border-border px-3 text-xs font-semibold text-pearl hover:border-gold/50">Personal orders</Link>
      </div>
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
        <button
          type="button"
          onClick={() => {
            userInteractedRef.current = true;
            if (isMutedRef.current) {
              toast.info("Unmute Alert Ding to test chime");
              return;
            }
            playDing();
          }}
          className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          Test chime
        </button>
      </div>

      <div
        className="mt-4 flex flex-wrap items-center justify-between gap-2"
        aria-label="Order sort and mode controls"
      >
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sort orders">
          {(
            [
              { id: "recent_activity", label: "Recent activity" },
              { id: "newest_placed", label: "Newest placed" },
              { id: "urgent_live_dispatch", label: "Urgent live dispatch" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setSortBy(opt.id);
                setOffset(0);
              }}
              aria-pressed={sortBy === opt.id}
              className={`min-h-11 rounded-full px-3 text-xs font-semibold transition ${
                sortBy === opt.id
                  ? "bg-emerald-500/20 text-foreground ring-1 ring-emerald-400/50"
                  : "bg-card text-muted-foreground ring-1 ring-border hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setExcludeSandbox((v) => !v);
            setOffset(0);
          }}
          aria-pressed={excludeSandbox}
          data-testid="admin-orders-exclude-sandbox"
          className={`min-h-11 rounded-full px-3.5 text-xs font-semibold transition ${
            excludeSandbox
              ? "bg-gold/20 text-gold ring-1 ring-gold/50"
              : "bg-card text-muted-foreground ring-1 ring-border hover:text-foreground"
          }`}
        >
          {excludeSandbox ? "Live & Free only" : "Showing Live + Sandbox"}
        </button>
      </div>

      {merchantMode && (
        <p role="status" className="mt-4 rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground" data-testid="merchant-global-work-count">
          {storeWorkCount === null
            ? "Live/free store work count unavailable"
            : storeWorkCount === 1
              ? "1 live/free store order needs attention across all pages"
              : `${storeWorkCount} live/free store orders need attention across all pages`}
        </p>
      )}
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
            {s !== "all" && typeof statusCounts[s] === "number" ? ` (${statusCounts[s]})` : ""}
          </button>
        ))}
      </div>

      <section
        aria-label="Order views and refinements"
        className="mt-4 rounded-xl border border-border bg-card p-3 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Saved views</h2>
          <span className="text-[11px] text-muted-foreground">
            Preferences stored on this device
          </span>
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
              setFromDate("");
              setThroughDate("");
            }}
            className="min-h-11 rounded-lg border border-border px-3 text-xs text-foreground hover:border-emerald-400/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
          >
            All orders
          </button>
          {savedViews.map((view) => (
            <div
              key={view.id}
              className="inline-flex min-h-11 items-center rounded-lg border border-border"
            >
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
              onChange={(event) => {
                setCategory(event.target.value as MerchantOrderCategory);
                setOffset(0);
              }}
              className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="all">All categories</option>
              <option value="store_product">Product orders</option>
              <option value="competition">Competitions</option>
              <option value="mixed">Mixed baskets · review</option>
              <option value="unclassified">Unclassified history</option>
              <option value="free_claim">Verified free claims</option>
              <option value="review">Order source needs review</option>
            </select>
          </label>
          <label className="text-xs text-muted-foreground">
            Store
            <select
              value={storeFilter}
              onChange={(event) => {
                setStoreFilter(event.target.value as "all" | "ilwir");
                setOffset(0);
              }}
              className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="all">All stores</option>
              <option value="ilwir">ILWIR</option>
              {/* Little Egypt Shop left this app on 14 Dec 2026 and no order
                  carries its store_slug any more, so the option could only
                  ever return nothing - which reads as "the shop has orders". */}
            </select>
          </label>
          <label className="text-xs text-muted-foreground">
            Payment mode
            <select
              value={paymentModeFilter}
              onChange={(event) => {
                setPaymentModeFilter(event.target.value as MerchantOrderPaymentMode);
                setOffset(0);
              }}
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
              onChange={(event) => {
                setActionFilter(event.target.value as MerchantOrderAction);
                setOffset(0);
              }}
              className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="all">All actions</option>
              <option value="payment_review">Payment review</option>
              <option value="refund_review">Refund review</option>
              <option value="parcel_review">Product dispatch candidates</option>
            </select>
          </label>
        </div>
        <div
          className="mt-3 grid gap-3 sm:grid-cols-2"
          aria-label="Order date range in Malaysia time"
        >
          <label className="text-xs text-muted-foreground">
            From date (Malaysia time)
            <input
              type="date"
              value={fromDate}
              max={throughDate || undefined}
              onChange={(event) => {
                setFromDate(event.target.value);
                setOffset(0);
              }}
              className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
            />
          </label>
          <label className="text-xs text-muted-foreground">
            Through date (Malaysia time)
            <input
              type="date"
              value={throughDate}
              min={fromDate || undefined}
              onChange={(event) => {
                setThroughDate(event.target.value);
                setOffset(0);
              }}
              className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
            />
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
          All filters above, customer search and the Malaysia-time date range are applied
          server-side before pagination. {total} matching orders across the complete scanned set.
          When the scan cannot prove completeness, the server refuses the result rather than showing
          a partial total. Provider-transaction filters require Agent 1's provider contract.
        </p>
      </section>

      <div className="relative mt-3 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search all orders by ID, name, email, phone or city…"
          aria-label="Search all orders"
          className="min-h-11 w-full rounded-xl bg-card py-2 pl-9 pr-3 text-sm text-foreground ring-1 ring-emerald-900/50 placeholder:text-muted-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
        />
      </div>

      {category === "free_claim" && <div className="mt-4"><FreeClaimSummary /></div>}

      {!isLoading && shown.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-border bg-card px-5 py-3 text-sm">
          <span className="text-foreground">
            <b className="font-semibold">{total}</b>{" "}
            {status === "all" ? "orders" : `${status} orders`}
          </span>
          <span className="text-muted-foreground">
            Listed order totals on this page (includes test/pending; not captured revenue):
            {listedTotalsByCurrency.size === 0
              ? " Unavailable"
              : [...listedTotalsByCurrency.entries()].map(([currency, cents]) => (
                  <b className="ml-1 text-foreground" key={currency}>
                    {money(cents, currency)}
                  </b>
                ))}
          </span>
          {needsAction > 0 && (
            <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/30">
              {needsAction === 1 ? "1 physical order on this page needs action" : `${needsAction} physical orders on this page need action`}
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
              : category !== "all" ||
                  paymentModeFilter !== "all" ||
                  actionFilter !== "all" ||
                  storeFilter !== "all" ||
                  fromDate ||
                  throughDate
                ? "No orders match these server filters."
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
          <div className="space-y-4">
            {shown.map((o: AdminOrderRow) => {
              const kind = merchantOrderPresentationKind(o);
              const physicalOrder = kind === "physical";
              const isSandbox = o.payment_mode === "sandbox";
              const action = physicalOrder && !isSandbox ? nextOrderAction(o.status) : null;
              const isNew = newRowIds.has(o.id);
              return (
                <div
                  key={o.id}
                  className={`rounded-2xl border p-4 sm:p-6 transition-all space-y-4 ${
                    isNew
                      ? prefersReducedMotion
                        ? "border-emerald-400 bg-emerald-500/10 ring-1 ring-emerald-400"
                        : "border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400/80 animate-pulse duration-1000"
                      : "border-border bg-card hover:border-emerald-500/30"
                  }`}
                >
                  {/* Zone 1: Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {isNew && (
                        <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-black">
                          New
                        </span>
                      )}
                      <a
                        href={`/admin/orders/${o.id}`}
                        className="font-display text-base font-bold uppercase tracking-widest text-foreground hover:text-emerald-300"
                      >
                        #{o.id.slice(0, 8)}
                      </a>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1 ${STATUS_COLORS[o.status] ?? "bg-gray-500/20 text-gray-300 ring-gray-400/30"}`}
                      >
                        {orderStatusLabel(o)}
                      </span>
                      <span className="rounded-full border border-border bg-background/70 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {MERCHANT_ORDER_KIND_COPY[kind]?.title ?? kind}
                      </span>
                      {(o as { store_slug?: string }).store_slug === "littleegyptshop" && (
                        <span className="rounded-full border border-[#D79C46]/50 bg-[#D79C46]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#D79C46]">
                          Little Egypt Shop
                        </span>
                      )}
                      <PaymentModeBadge order={o} />
                      <OrderFreeChip order={o} />
                      {o.business_domain === "store_product" && o.product_kind_resolution !== "verified" && (
                        <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200"
                          title="Product variants could not all be verified; parcel controls are disabled until the order is reviewed.">
                          Product types unverified
                        </span>
                      )}
                      {requiresCompetitionReview(o) && (
                        <span
                          data-testid="competition-entitlement-badge"
                          className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200"
                        >
                          {o.business_domain === "mixed"
                            ? "Mixed competition basket"
                            : o.order_entitlements?.some(
                                  (ent: { kind: string }) => ent.kind === "flex_entry",
                                )
                              ? "Flex League entitlement"
                              : "Competition entitlement"}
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
                    <div className="text-right shrink-0">
                      <p className="font-display text-base font-bold tabular-nums text-foreground">
                        {money(o.total_cents, o.currency)}
                      </p>
                      {(() => {
                        const createdMs = Date.parse(o.created_at);
                        const updatedIso = (o as any).updated_at as string | null | undefined;
                        const updatedMs = updatedIso ? Date.parse(updatedIso) : NaN;
                        const hasDistinctUpdate =
                          Number.isFinite(updatedMs) &&
                          Number.isFinite(createdMs) &&
                          Math.abs(updatedMs - createdMs) > 60_000;
                        return hasDistinctUpdate && updatedIso ? (
                          <div className="text-[11px] text-muted-foreground">
                            <p className="text-foreground/85">
                              Updated {new Date(updatedIso).toLocaleString()}
                            </p>
                            <p>Placed {new Date(o.created_at).toLocaleString()}</p>
                          </div>
                        ) : (
                          <p className="text-[11px] text-muted-foreground">
                            Placed {new Date(o.created_at).toLocaleString()}
                          </p>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Zone 2: Full-width Customer-Parity Admin Progress Track */}
                  <AdminOrderStatusTrack
                    status={o.status}
                    kind={kind}
                    paymentMode={o.payment_mode}
                    productionLocked={Boolean((o as any).production_locked_at)}
                    isFree={orderIsFree(o)}
                  />

                  {/* Zone 3: Spacious 12-col Body Grid (Customer + Items/Personalization) */}
                  <div className="grid gap-4 md:grid-cols-12">
                    <div className="md:col-span-5 space-y-1.5">
                      <div className="flex items-center gap-2.5">
                        <AvatarTier
                          userId={o.user_id}
                          avatarUrl={o.customer_avatar_url}
                          displayName={o.customer_name ?? o.shipping_name ?? "Customer"}
                          tier={asDisplayTier(o.customer_tier)}
                          size={32}
                          noOpen
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {o.shipping_name || o.customer_name || "Customer"}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {[o.shipping_phone, o.guest_email ?? (o as any).customer_email].filter(Boolean).join(" · ") || "No contact info"}
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {physicalOrder
                          ? [o.shipping_address, o.shipping_city, o.shipping_postcode, o.shipping_country]
                              .filter(Boolean)
                              .join(", ") || "Shipping address not recorded"
                          : "Account delivery — no physical parcel needed"}
                      </p>
                    </div>
                    <div className="md:col-span-7">
                      <ul className="space-y-1.5 text-xs text-foreground/85">
                        {requiresCompetitionReview(o) && (
                          <li className="text-amber-200">
                            No merchandise to ship — competition access is handled separately
                          </li>
                        )}
                        {(o.order_items ?? []).map(
                          (it: Database["public"]["Tables"]["order_items"]["Row"]) => (
                            <li key={it.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-background/50 px-2.5 py-1.5">
                              <span>
                                <strong className="font-semibold">{it.quantity}×</strong> {it.product_title}
                                {it.variant_label ? ` (${it.variant_label})` : ""}
                                {(it as any).personalization_text ? (
                                  <span className="ml-1.5 inline-flex rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                    Print: {String((it as any).personalization_text)}
                                  </span>
                                ) : null}
                                {((it as any).customer_input_snapshot?.display ?? []).map((part: any) => (
                                  <span
                                    key={part.id ?? part.label}
                                    data-testid="admin-order-list-print-part"
                                    className="ml-1.5 inline-flex rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
                                  >
                                    {part.label}: {String(part.value)}
                                  </span>
                                ))}
                              </span>
                              <span className="tabular-nums text-muted-foreground">
                                {money(it.unit_price_cents * it.quantity, o.currency)}
                              </span>
                            </li>
                          ),
                        )}
                      </ul>
                    </div>
                  </div>

                  {/* Zone 4: Full-width Horizontal Fast-Actions Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {action && (
                        <button
                          type="button"
                          onClick={() => advance(o)}
                          disabled={mutation.isPending}
                          className="inline-flex min-h-11 items-center rounded-xl bg-emerald-500 px-4 text-xs font-bold text-black hover:bg-emerald-400 disabled:opacity-50"
                        >
                          {mutation.isPending ? "Updating…" : action.label}
                        </button>
                      )}
                      {physicalOrder && !isSandbox && orderWaitingReason(o.status) && (
                        <span className="text-xs text-muted-foreground">
                          {orderWaitingReason(o.status)}
                        </span>
                      )}
                      <a
                        href={`/admin/orders/${o.id}`}
                        aria-label={`Open order ${o.id.slice(0, 8)}`}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3.5 text-xs font-semibold text-pearl hover:border-gold"
                      >
                        {merchantOrderPrimaryAction(o)} <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      {physicalOrder && !isSandbox && (
                        <Link
                          to="/admin/orders/$id/slip"
                          params={{ id: o.id }}
                          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-3 text-xs font-medium text-foreground hover:border-emerald-400/40"
                        >
                          Packing slip
                        </Link>
                      )}
                      {o.user_id && (
                        <Link to="/dm/$userId" params={{userId:o.user_id}} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border px-3 text-xs font-medium text-pearl hover:border-emerald-400/40">
                          Message customer
                        </Link>
                      )}
                      {mailtoLink(o.guest_email ?? (o as any).customer_email, o.id) && (
                        <a
                          href={mailtoLink(o.guest_email ?? (o as any).customer_email, o.id) as string}
                          aria-label={`Email ${o.shipping_name ?? "customer"} about order ${o.id.slice(0, 8)}`}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border px-3 text-xs font-medium text-foreground hover:border-emerald-400/40"
                        >
                          <Mail className="h-3.5 w-3.5" /> Email buyer
                        </a>
                      )}
                    </div>
                    {canCancelOrder(o.status) &&
                      (orderIsFree(o) ? (
                        // A free claim has nothing to cancel: no payment was taken.
                        // The real action is revoking the digital entitlement on the detail page.
                        <Link
                          to="/admin/orders/$id"
                          params={{ id: o.id }}
                          className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-amber-500/30 px-3 text-xs font-semibold text-amber-300 hover:bg-amber-500/10 hover:text-amber-200"
                        >
                          <X className="h-3.5 w-3.5" /> Revoke access
                        </Link>
                      ) : String(o.payment_mode ?? "").toLowerCase() === "live" &&
                        (o.status === "paid" || o.status === "packed") ? (
                        // The server refuses to cancel an order that moved real money
                        // (PAID_ORDER_REQUIRES_REFUND_FLOW); point at the working path instead.
                        // Only KNOWN live orders swap: sandbox keeps Cancel Test Order, and
                        // pre-column unknown-mode orders keep Cancel with the explanatory toast.
                        <Link
                          to="/admin/orders/$id"
                          params={{ id: o.id }}
                          className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-orange-500/30 px-3 text-xs font-semibold text-orange-300 hover:bg-orange-500/10 hover:text-orange-200"
                        >
                          <X className="h-3.5 w-3.5" /> Refund
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => cancelOrder(o)}
                          disabled={mutation.isPending}
                          className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-red-500/30 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/10 hover:text-red-200 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" /> {isSandbox ? "Cancel Test Order" : "Cancel"}
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        </StoreAdminSurfaceState>
      </div>

      <Dialog
        open={Boolean(shipFor)}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setShipFor(null);
        }}
      >
        <DialogContent
          className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl border border-border bg-zinc-950 p-5"
          onEscapeKeyDown={(event) => {
            if (mutation.isPending) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (mutation.isPending) event.preventDefault();
          }}
        >
          <DialogTitle className="flex items-center gap-2 font-display text-lg text-foreground">
            <Truck className="h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true" />
            Ship order {shipFor ? "#" + shipFor.slice(0, 8).toUpperCase() : ""}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-muted-foreground">
            Recording a tracking number asks the server to update fulfilment. This is not complete
            until the server confirms the order status.
          </DialogDescription>
          <label
            htmlFor="admin-order-courier"
            className="mt-4 block text-xs font-semibold text-muted-foreground"
          >
            Courier (optional)
          </label>
          <input
            id="admin-order-courier"
            value={courier}
            disabled={mutation.isPending}
            onChange={(e) => setCourier(e.target.value)}
            placeholder="e.g. J&T, Pos Laju"
            className="mt-1 min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
          />
          <label
            htmlFor="admin-order-tracking"
            className="mt-3 block text-xs font-semibold text-muted-foreground"
          >
            Tracking number
          </label>
          <input
            id="admin-order-tracking"
            value={tracking}
            required
            disabled={mutation.isPending}
            onChange={(e) => setTracking(e.target.value)}
            placeholder="Tracking number"
            className="mt-1 min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
          />
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setShipFor(null)}
              disabled={mutation.isPending}
              className="min-h-11 rounded-lg border border-border px-4 text-sm text-foreground disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!shipFor || !tracking.trim() || mutation.isPending}
              aria-busy={mutation.isPending}
              onClick={confirmShip}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-black disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
            >
              <Truck className="h-4 w-4" aria-hidden="true" />
              {mutation.isPending ? "Confirming with server…" : "Mark shipped"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
