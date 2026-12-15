import { paymentInstrumentPresentation } from "@/lib/store/payment-instrument";
import { requireOrderWriteAck } from "@/lib/store/order-write-ack";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { readForCustomer } from "@/lib/store/customer-read-scope";
import { useAdminOrderDetailRealtime } from "@/hooks/use-admin-order-detail-realtime";
import { toast } from "sonner";
import {
  getOrderDetailAdmin,
  retryPaidDeliveryJobAdmin,
  recordOrderItemManufacturing,
  updateOrderStatus,
  approveManualPayment,
  addOrderNote,
  cancelOrder,
  listShippingRates,
  assignOrderShipping,
  updatePaymentStatus,
  listOrderEntitlementsAdmin,
  revokeOrderEntitlementAdmin,
  resendOrderReceiptAdmin,
} from "@/lib/admin.functions";
import { refundOrder } from "@/lib/refund/refund-order";
import { recordDashboardRefund } from "@/lib/refund/dashboard-refund";
import { presentAdminRefund } from "@/lib/refund/admin-refund-presentation";
import { OrderEmailComposerModal } from "@/components/admin/OrderEmailComposerModal";
import { trackRefund } from "@/lib/commerce-events";
import { downloadManufacturingWorkbook, manufacturingExportRows } from "@/lib/packing-slip";
import { CARRIERS, summariseShipment } from "@/lib/shipping-carriers";
import { orderPaymentMode, orderStatusLabel, paymentModeBadge } from "@/lib/payment-mode";
import { merchantOrderPresentationKind, MERCHANT_ORDER_KIND_COPY } from "@/lib/store/merchant-order-presentation";
import {
  ArrowLeft,
  Printer,
  Package,
  User,
  CreditCard,
  Truck,
  Mail,
  Clock,
  StickyNote,
  XCircle,
  CheckCircle2,
  Send,
  ExternalLink,
  MessageSquare,
  BadgeCheck,
  Loader2,
  Download,
  Lock,
  Unlock,
  Check,
} from "lucide-react";
import { setOrderProductionLock, transitionOrder } from "@/lib/store-admin.functions";
import { AdminAccessDeniedNotice, isAdminDenied } from "@/components/admin/AdminAccessDeniedNotice";
import { OrderActions } from "@/components/admin/OrderDetailActions";
import { OrderRecoveryActions } from "@/components/admin/OrderRecoveryActions";
import { OrderShippingAssignment } from "@/components/admin/OrderShippingAssignment";
import type { ShippingAssignmentInput } from "@/lib/store/order-operational-shipping";
import { OrderNotes } from "@/components/admin/OrderDetailNotes";
import { OrderEmailStatus } from "@/components/admin/OrderEmailStatus";
import { useHasAnyStaffRole } from "@/lib/use-is-admin";


/**
 * A server function can answer a transient failure with a soft-fallback
 * envelope ({ fallback: true, ... }) and HTTP 200. That resolves as data, not
 * as an error, so isError stays false. Treat it as the failed read it is:
 * never render it as "this was deleted" or "you have none". Same standard as
 * the My Sessions list (see _tabs.sessions.tsx).
 */
function isSoftFallback(value: unknown): boolean {
  return (
    !!value && typeof value === "object" && (value as { fallback?: boolean }).fallback === true
  );
}

export const Route = createFileRoute("/admin/orders/$id")({ component: OrderDetailPage });

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-500/20 text-yellow-300 ring-yellow-400/30",
  pending_review: "bg-amber-500/20 text-amber-300 ring-amber-400/30",
  paid: "bg-green-500/20 text-green-300 ring-green-400/30",
  packed: "bg-blue-500/20 text-blue-300 ring-blue-400/30",
  shipped: "bg-purple-500/20 text-purple-300 ring-purple-400/30",
  delivered: "bg-emerald-500/20 text-emerald-300 ring-emerald-400/30",
  cancelled: "bg-red-500/20 text-red-300 ring-red-400/30",
  refunded: "bg-orange-500/20 text-orange-300 ring-orange-400/30",
  failed: "bg-red-500/20 text-red-300 ring-red-400/30",
  abandoned: "bg-gray-500/20 text-gray-300 ring-gray-400/30",
};

const PAYMENT_STATUSES = ["pending", "failed", "pending_review"] as const;

function money(c: number, cur = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: cur }).format(
    (c ?? 0) / 100,
  );
}

// Email-first customer contact (Shopify/Shopee standard). Phone is delivery-only;
// member orders use the in-app message action, guest orders get a mailto.
function mailtoLink(email?: string | null, orderId?: string) {
  if (!email) return null;
  const subject = encodeURIComponent(
    `ILWIR Order #${(orderId ?? "").slice(0, 8).toUpperCase()}`,
  );
  return `mailto:${email}?subject=${subject}`;
}

const STEPPER_STAGES = [
  { key: "pending", label: "Pending" },
  { key: "paid", label: "Paid" },
  { key: "production_locked", label: "Production Locked" },
  { key: "packed", label: "Packed" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
] as const;

function computeStageIndex(status: string, lockedAt: string | null | undefined): number {
  if (status === "pending" || status === "pending_review") return 0;
  if (status === "paid") {
    return lockedAt ? 2 : 1;
  }
  if (status === "packed") return 3;
  if (status === "shipped") return 4;
  if (status === "delivered") return 5;
  return -1;
}

function OrderDetailPage() {
  const { id } = Route.useParams() as { id: string };
  const { user, authConfirmed, actorRevision } = useAuth();
  const actor = authConfirmed ? user?.id ?? null : null;
  // Owner decision 2026-09-30: admin and store_manager can refund (matches assertRefundAdmin).
  const canRefund = useHasAnyStaffRole(["admin", "store_manager"]) === true;
  const fetchDetail = useServerFn(getOrderDetailAdmin);
  const transitionFn = useServerFn(transitionOrder);
  const lockFn = useServerFn(setOrderProductionLock);
  const addNote = useServerFn(addOrderNote);
  const cancelMut = useServerFn(cancelOrder);
  const listRates = useServerFn(listShippingRates);
  const assignShip = useServerFn(assignOrderShipping);
  const updPayment = useServerFn(updatePaymentStatus);
  const approveReceipt = useServerFn(approveManualPayment);
  const retryDelivery = useServerFn(retryPaidDeliveryJobAdmin);
  const qc = useQueryClient();
  // Opt-in restock (Shopify-style): when cancelling/refunding, the admin decides
  // whether the units return to sellable stock. Off by default — no phantom restock.
  const [restockOnReverse, setRestockOnReverse] = useState(false);
  const [blankConfirmed, setBlankConfirmed] = useState<Record<string, boolean>>({});
  const [emailComposerOpen, setEmailComposerOpen] = useState(false);

  const { data, isLoading, error, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ["admin-order-detail", id, actor, actorRevision],
    queryFn: ({ signal }) => readForCustomer({
      actor, revision: actorRevision, signal, current: authBoot.getState,
      read: (transport) => fetchDetail({ ...transport, data: { order_id: id } }),
    }),
    enabled: !!actor,
    placeholderData: undefined,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchInterval: (query) => query.state.data && !query.state.error ? 20000 : false,
    refetchIntervalInBackground: false,
  });
  useAdminOrderDetailRealtime(id, actor, actorRevision, !!data?.order && !error);

  const { data: rates } = useQuery({
    queryKey: ["admin-shipping-rates"],
    queryFn: () => listRates(),
  });

  const statusMut = useMutation({
    mutationFn: async (v: {
      id: string;
      status: string;
      from_status?: string;
      tracking_number?: string;
      carrier?: string;
      tracking_url?: string;
    }) =>
      requireOrderWriteAck(await transitionFn({
        data: {
          order_id: v.id,
          to: v.status,
          from_status: v.from_status ?? (data as any)?.order?.status ?? "pending",
          carrier: v.carrier,
          tracking_number: v.tracking_number,
          tracking_url: v.tracking_url,
        },
      }), { id: v.id, status: v.status }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success(`Order marked ${String(v.status).replace("_", " ")}`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update order status"),
  });

  const lockMutation = useMutation({
    mutationFn: (locked: boolean) =>
      lockFn({
        data: {
          order_id: id,
          locked,
        },
      }),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      if (res?.pending_migration) {
        toast.info(res.error || "Production lock pending migration M2.");
      } else {
        toast.success(res.locked ? "Production locked" : "Production unlocked");
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update production lock"),
  });

  const recordManufacturing = useServerFn(recordOrderItemManufacturing);
  const manufacturingMut = useMutation({
    mutationFn: (v: { item_id: string; action: "start_printing" | "inspect_blank";
      unused?: boolean; unprinted?: boolean; sellable?: boolean }) => recordManufacturing({ data: v }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      setBlankConfirmed((old) => ({ ...old, [result.item_id]: false }));
      toast.success(result.already ? "Manufacturing state already recorded" :
        result.action === "start_printing" ? "Printing started for this line" : "Blank inspection recorded");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not record manufacturing"),
  });

  const noteMut = useMutation({
    mutationFn: (v: { order_id: string; operation_id: string; body: string; is_internal: boolean }) =>
      addNote({ data: v }),
    throwOnError: false,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["order-operational-timeline", id] });
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      toast.success("Note added");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not add note"),
  });

  const cancelMutation = useMutation({
    mutationFn: (v: { order_id: string; reason?: string; restock?: boolean }) =>
      cancelMut({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success("Order cancelled");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not cancel order"),
  });

  const shipMut = useMutation({
    mutationFn: (v: ShippingAssignmentInput) => assignShip({ data: v }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      toast.success("Operational shipping choice recorded. Checkout amounts unchanged.");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update shipping"),
  });

  const paymentMut = useMutation({
    mutationFn: (v: { id: string; status: string; restock?: boolean }) => updPayment({ data: v }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      toast.success(`Payment marked ${v.status}`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update payment"),
  });

  const approveReceiptMut = useMutation({
    mutationFn: (payment_id: string) => approveReceipt({ data: { payment_id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success("Receipt approved");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not approve receipt"),
  });

  const retryDeliveryMut = useMutation({
    mutationFn: (job_id: string) => retryDelivery({ data: { order_id: id, job_id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", id] });
      toast.success("Email delivery queued for retry");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not retry email delivery"),
  });

  const recordRefundFn = useServerFn(recordDashboardRefund);
  const recordRefundMut = useMutation({
    mutationFn: (v: { orderId: string; providerRef: string; amountCents?: number; note?: string }) =>
      recordRefundFn({ data: v }),
    onSuccess: (res: any, v) => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", v.orderId] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      toast.success(
        res?.alreadyApplied
          ? "This refund reference was already recorded"
          : res?.fullyRefunded
            ? "Recorded. Order marked refunded"
            : "Partial refund recorded",
      );
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not record the refund"),
  });
  const refundFn = useServerFn(refundOrder);
  // The idempotency key MUST be stable for the same order. An attempt counter
  // minted a fresh key on every click, so a double-click sent a SECOND real
  // refund to the provider. One full refund per order = one key.
  const refundMut = useMutation({
    mutationFn: (v: { orderId: string; reason?: string; restock?: boolean }) =>
      refundFn({
        data: {
          orderId: v.orderId,
          idempotencyKey: `refund:${v.orderId}:full`,
          reason: v.reason,
          restock: v.restock === true,
        },
      }),
    onSuccess: (res, v) => {
      qc.invalidateQueries({ queryKey: ["admin-order-detail", v.orderId] });
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      const o: any = data?.order ?? data;
      const presentation = presentAdminRefund(res, o?.id === v.orderId ? o : null);
      if (presentation.tone === "warning") toast.warning(presentation.message);
      else if (presentation.tone === "error") toast.error(presentation.message);
      else toast.success(presentation.message);
      // Analytics is not the refund ledger. Never report an unconfirmed,
      // replayed, Sandbox, unknown-environment or partial-line refund.
      if (presentation.analyticsAmountCents === null || o?.id !== v.orderId) return;
      const refundItems = Array.isArray(o?.order_items)
        ? o.order_items.map((it: any) => ({
            item_id: String(it.product_id ?? it.variant_id ?? it.id ?? "unknown"),
            item_name: String(it.title ?? it.product_title ?? "Item"),
            price: Number(it.unit_price_cents ?? 0) / 100,
            quantity: Number(it.quantity ?? 1),
            currency: String(o?.currency ?? "MYR"),
          }))
        : [];
      if (refundItems.length > 0) {
        trackRefund({
          transaction_id: String(o?.id ?? id),
          items: refundItems,
          value: presentation.analyticsAmountCents / 100,
          currency: String(o?.currency ?? "MYR"),
        });
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not refund order"),
  });

  if (!authConfirmed || isLoading) {
    return (
      <div data-testid="admin-order-detail-loading" className="p-10 text-muted-foreground flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
        <span>Loading order #{id.slice(0, 8)}…</span>
      </div>
    );
  }

  if (error || isSoftFallback(data)) {
    if (error && isAdminDenied(error)) {
      return (
        <div data-testid="admin-order-detail-restricted" className="p-6">
          <AdminAccessDeniedNotice surface="Order detail" error={error} />
        </div>
      );
    }
    return (
      <div
        role="alert"
        data-testid="admin-order-detail-failed"
        className="m-6 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-100"
      >
        <p className="font-semibold text-rose-200">Couldn't load order #{id.slice(0, 8)}</p>
        <p className="mt-1 text-xs text-rose-200/80">
          {(error as Error)?.message || "The order service is temporarily unavailable."}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => refetch()}
            className="rounded-full border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
          >
            Retry
          </button>
          {/* A client on an older build retries into a function id the server
              no longer serves. Reloading is the only action that works then. */}
          <button
            onClick={() => window.location.reload()}
            className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-pearl"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }

  const d = data as any;
  if (!d?.order) {
    return (
      <div data-testid="admin-order-detail-empty" className="p-10 text-center text-muted-foreground">
        <p className="text-rose-300 font-medium">Order not found</p>
        <p className="text-xs mt-1">Order #{id} was not found in the database.</p>
      </div>
    );
  }

  const { order: o, payments, notes, timeline, delivery, receiptLog } = d as typeof d & { receiptLog?: import("@/components/admin/OrderEmailStatus").ReceiptLog };
  const status = o.status as string;
  const presentationKind = merchantOrderPresentationKind(o);
  const physicalFulfilment = presentationKind === "physical";
  const productionRows = physicalFulfilment ? manufacturingExportRows(o.id, o.order_items ?? []) : [];
  const competitionReview = presentationKind === "competition" || presentationKind === "competition_mixed";

  return (
    <div data-testid="admin-order-detail-success" className="px-4 pb-16 pt-6 md:px-10">
      <div className="mx-auto max-w-2xl">
        {/* Header */}
        <div className="mb-6 flex items-center gap-3">
          <Link
            to="/admin/orders"
            className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="text-xs">Orders</span>
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <Package className="h-6 w-6 text-emerald-300" />
          <h1 className="font-display text-2xl font-bold text-foreground">
            Order #{o.id.slice(0, 8).toUpperCase()}
          </h1>
          <span
            className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-wider ring-1 ${STATUS_COLORS[status] ?? "bg-gray-500/20 text-gray-300 ring-gray-400/30"}`}
          >
            {orderStatusLabel(o)}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {new Date(o.created_at).toLocaleString()} · {money(o.total_cents, o.currency)}
        </p>

        {/* Which HitPay mode took this money. A sandbox order that looks like a
            real one is how a store ships goods nobody paid for. */}
        {(() => {
          const badge = paymentModeBadge(orderPaymentMode(o));
          if (!badge.prominent) return null;
          return (
            <p className="mt-2 inline-flex items-center rounded-full bg-amber-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-amber-200 ring-1 ring-amber-400/30">
              {badge.label}
            </p>
          );
        })()}

        <section aria-labelledby="order-category-heading" data-testid="order-category-summary" className="mt-4 rounded-xl border border-border bg-card p-4">
          <h2 id="order-category-heading" className="text-sm font-semibold text-foreground">
            {MERCHANT_ORDER_KIND_COPY[presentationKind].title}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {MERCHANT_ORDER_KIND_COPY[presentationKind].explanation}
          </p>
          {o.payment_mode === "sandbox" && (
            <p className="mt-2 text-xs font-semibold text-amber-200">
              Sandbox transaction · not captured live merchandise revenue
            </p>
          )}
          {Array.isArray(o.order_entitlements) && o.order_entitlements.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
              {o.order_entitlements.map((entry: any) => (
                <li key={entry.id} className="rounded-lg border border-border px-2 py-1">
                  {String(entry.kind ?? "Entitlement")} · {String(entry.state ?? "state not recorded")}
                </li>
              ))}
            </ul>
          )}
        </section>

        {competitionReview && (
          <div data-testid="competition-entitlement-only" role="status" className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-sm">
            <p className="font-semibold text-amber-100">
              {o.business_domain === "mixed"
                ? "Mixed competition and merchandise basket — review before fulfillment"
                : "Competition entry — not a physical store order"}
            </p>
            <p className="mt-1 text-xs text-foreground/80">
              This payment includes a league or competition entitlement. Parcel actions stay
              disabled until any physical merchandise is reviewed separately. Its payment and
              entitlement records remain unchanged.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {(o.order_entitlements ?? []).map((ent: any) => (
                <span key={ent.id} className="rounded-full border border-border px-2 py-1">
                  {ent.kind === "flex_entry" ? "Flex League" : String(ent.kind)} · {String(ent.state ?? "unknown")}
                </span>
              ))}
              <Link to="/admin/competitions" className="underline underline-offset-2 hover:text-foreground">
                Open competition management
              </Link>
            </div>
          </div>
        )}

        {/* Inventory Reservation Hold State (Model: product_variants.reserved + orders.reservation_expires_at) */}
        {(() => {
          if (!o.reservation_expires_at && !o.reservation_released) return null;
          const isReleased = Boolean(o.reservation_released);
          const isExpired = o.reservation_expires_at
            ? new Date(o.reservation_expires_at).getTime() <= Date.now()
            : false;
          return (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-border bg-gradient-to-r from-emerald-950/30 to-black/40 p-3 text-xs">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-300" />
                <div>
                  <span className="font-semibold text-foreground">Stock Hold: </span>
                  {isReleased ? (
                    <span className="text-zinc-400">Released (units returned to sellable stock)</span>
                  ) : isExpired ? (
                    <span className="text-rose-300">
                      Expired at {new Date(o.reservation_expires_at).toLocaleTimeString()} (pending cleanup)
                    </span>
                  ) : (
                    <span className="text-amber-200">
                      Active until {new Date(o.reservation_expires_at).toLocaleTimeString()}
                    </span>
                  )}
                </div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ring-1 ${
                  isReleased
                    ? "bg-zinc-500/15 text-zinc-400 ring-zinc-500/30"
                    : isExpired
                      ? "bg-rose-500/15 text-rose-300 ring-rose-400/30"
                      : "bg-amber-500/15 text-amber-300 ring-amber-400/30"
                }`}
              >
                {isReleased ? "Released" : isExpired ? "Expired" : "Active"}
              </span>
            </div>
          );
        })()}

        {physicalFulfilment && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            to="/admin/orders/$id/slip"
            params={{ id: o.id }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-[10px] uppercase tracking-widest text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/20"
          >
            <Printer className="h-3.5 w-3.5" />
            Packing slip
          </Link>
          {productionRows.length >= 1 && (
            <div className="w-full space-y-1.5 rounded-xl border border-border p-3">
              <button type="button"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold text-foreground hover:border-gold/40"
                onClick={() => downloadManufacturingWorkbook(`order-${o.id.slice(0, 8)}-manufacturing.xlsx`, productionRows)}>
                <Download className="h-4 w-4" aria-hidden="true" /> Production worksheet (.xlsx)
              </button>
              <p className="text-xs leading-relaxed text-muted-foreground">
                For printing staff: tracked items, quantities, personalised names and numbers, printing and restock status. Use the packing slip for the parcel.
              </p>
            </div>
          )}
          {(() => {
            const shipment = summariseShipment(o);
            if (!shipment.hasShipment) return null;
            return shipment.trackingUrl ? (
              <a
                href={shipment.trackingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-[10px] uppercase tracking-widest text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/20"
              >
                <Truck className="h-3.5 w-3.5" />
                {shipment.label}
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/5 px-3 py-1.5 text-[10px] uppercase tracking-widest text-muted-foreground ring-1 ring-emerald-900/40">
                <Truck className="h-3.5 w-3.5" />
                {shipment.label}
              </span>
            );
          })()}
          </div>
        )}

        {/* Horizontal Stepper (T041) — merchandise only */}
        {physicalFulfilment && (() => {
          const currentStepIdx = computeStageIndex(status, o.production_locked_at);
          const isTerminal = ["cancelled", "refunded", "failed", "abandoned"].includes(status);

          return (
            <div className="mt-5 rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-[10px] uppercase tracking-widest text-muted-foreground">
                  Fulfillment progress
                </span>
                {o.production_locked_at && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/40">
                    <Lock className="h-3 w-3" /> Production Locked
                  </span>
                )}
              </div>

              {/* Horizontal Stepper track */}
              <div className="relative overflow-x-auto pb-2 scrollbar-none">
                <div className="flex min-w-[540px] items-center justify-between">
                  {STEPPER_STAGES.map((step, idx) => {
                    const isCurrent = idx === currentStepIdx;
                    const isPast = currentStepIdx >= 0 && idx < currentStepIdx;
                    return (
                      <div
                        key={step.key}
                        className="relative flex flex-1 flex-col items-center text-center"
                      >
                        {/* Connecting track line */}
                        {idx > 0 && (
                          <div
                            className={`absolute left-0 right-1/2 top-3.5 -z-0 h-0.5 -translate-y-1/2 ${
                              isPast || isCurrent ? "bg-emerald-500/70" : "bg-border"
                            }`}
                          />
                        )}
                        {idx < STEPPER_STAGES.length - 1 && (
                          <div
                            className={`absolute left-1/2 right-0 top-3.5 -z-0 h-0.5 -translate-y-1/2 ${
                              isPast ? "bg-emerald-500/70" : "bg-border"
                            }`}
                          />
                        )}

                        {/* Step circle node */}
                        <div
                          className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-all ${
                            isCurrent
                              ? "bg-emerald-500 text-black ring-4 ring-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.5)]"
                              : isPast
                                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                                : "bg-zinc-900 text-zinc-500 ring-1 ring-border"
                          }`}
                        >
                          {isPast ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                        </div>

                        {/* Step Label */}
                        <span
                          className={`mt-2 text-[10px] font-semibold uppercase tracking-wider ${
                            isCurrent
                              ? "text-emerald-300 font-bold"
                              : isPast
                                ? "text-foreground/80"
                                : "text-muted-foreground/60"
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Single Primary Next-Action Bar */}
              <div className="mt-5 border-t border-border/70 pt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-muted-foreground">
                  {isTerminal ? (
                    <span className="text-rose-300 font-medium">This order is {status}. No forward transitions available.</span>
                  ) : currentStepIdx === 0 ? (
                    status === "pending_review" ? "Manual payment (DuitNow / WhatsApp) awaiting verification." : "Awaiting verified payment settlement."
                  ) : currentStepIdx === 1 ? (
                    "Payment confirmed. Pack items only when they are ready for dispatch; use production lock if printing is required."
                  ) : currentStepIdx === 2 ? (
                    "Production is locked. Mark packed when physical items are ready."
                  ) : currentStepIdx === 3 ? (
                    "Order is packed. Add carrier and tracking number to ship."
                  ) : currentStepIdx === 4 ? (
                    "Order is in transit with carrier. Confirm delivery when received."
                  ) : (
                    "Order successfully delivered to customer."
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {o.payment_mode === "sandbox" ? (
                    <span className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 text-xs font-semibold text-amber-200">
                      <Lock className="h-3.5 w-3.5" /> Test Order · Fulfilment Locked
                    </span>
                  ) : (
                    <>
                  {currentStepIdx === 0 && status === "pending_review" && payments?.[0]?.id && (
                    <button
                      type="button"
                      disabled={approveReceiptMut.isPending}
                      onClick={() => approveReceiptMut.mutate(payments[0].id)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-black hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Approve & Clear Review
                    </button>
                  )}

                  {currentStepIdx === 1 && (
                    <>
                      <button
                        type="button"
                        disabled={lockMutation.isPending}
                        onClick={() => lockMutation.mutate(true)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-black hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <Lock className="h-3.5 w-3.5" /> Lock Production
                      </button>
                      <button
                        type="button"
                        disabled={statusMut.isPending}
                        onClick={() =>
                          statusMut.mutate({ id: o.id, status: "packed", from_status: "paid" })
                        }
                        className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4"
                      >
                        Mark packed
                      </button>
                    </>
                  )}

                  {currentStepIdx === 2 && (
                    <>
                      <button
                        type="button"
                        disabled={statusMut.isPending}
                        onClick={() =>
                          statusMut.mutate({ id: o.id, status: "packed", from_status: "paid" })
                        }
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-black hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <Package className="h-4 w-4" /> Mark Packed
                      </button>
                      <button
                        type="button"
                        disabled={lockMutation.isPending}
                        onClick={() => lockMutation.mutate(false)}
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-amber-300"
                      >
                        <Unlock className="h-3 w-3" /> Unlock Production
                      </button>
                    </>
                  )}

                  {currentStepIdx === 3 && (
                    <button
                      type="button"
                      disabled={statusMut.isPending}
                      onClick={() => {
                        const target = document.getElementById("order-fulfilment-card");
                        target?.scrollIntoView({ behavior: "smooth" });
                        toast.info("Enter courier & tracking number in Fulfilment below to ship");
                      }}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-black hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <Truck className="h-4 w-4" /> Ready to Ship
                    </button>
                  )}

                  {currentStepIdx === 4 && (
                    <button
                      type="button"
                      disabled={statusMut.isPending}
                      onClick={() =>
                        statusMut.mutate({ id: o.id, status: "delivered", from_status: "shipped" })
                      }
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-black hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Mark Delivered
                    </button>
                  )}

                  {currentStepIdx === 5 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/40">
                      <Check className="h-4 w-4" /> Completed
                    </span>
                  )}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Status Timeline */}
        <Section icon={<Clock className="h-4 w-4" />} title="Timeline">
          <div className="space-y-2">
            <TimelineEntry status="created" at={o.created_at} />
            {timeline.map((t: any, i: number) => (
              <TimelineEntry key={i} status={t.status} at={t.at} tracking={t.tracking_number} />
            ))}
          </div>
        </Section>

        <Section icon={<Mail className="h-4 w-4" />} title="Order email">
          <OrderEmailStatus
            key={id+":"+actor+":"+actorRevision}
            delivery={delivery}
            receiptLog={receiptLog}
            orderStatus={status}
            isGuest={!!o.guest_email}
            isFetching={isFetching}
            checkedAt={dataUpdatedAt}
            onRefresh={async()=>{
              const result=await refetch({cancelRefetch:false});
              if(result.isError)throw new Error("Email status refresh failed");
              return result.data?.delivery?.state==="ready"?"ready":"unavailable";
            }}
            retryPending={retryDeliveryMut.isPending}
            onRetry={jobId=>retryDeliveryMut.mutate(jobId)}
          />
        </Section>

        {/* Actions */}
        <Section icon={<CheckCircle2 className="h-4 w-4" />} title="Actions">
          <OrderRecoveryActions key={id+":"+actor+":"+actorRevision} orderId={o.id} availability={o.recovery_availability}/>
          {physicalFulfilment && ["paid", "packed"].includes(status) && (
            <label className="mb-4 flex min-h-11 items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={restockOnReverse}
                onChange={(event) => setRestockOnReverse(event.target.checked)} />
              Restock only inspected, unprinted sellable units after cancel or full refund
            </label>
          )}
          {competitionReview ? (
            <div className="space-y-3 text-xs text-amber-200">
              <p>
                No physical fulfillment is permitted for this competition entitlement.
                Withdrawal, refunds and access rights require their dedicated verified workflows.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Link to="/admin/competitions" className="underline underline-offset-2 hover:text-foreground">
                  Competition access and withdrawal
                </Link>
                <Link to="/admin/payments" className="underline underline-offset-2 hover:text-foreground">
                  Payment review and refunds
                </Link>
              </div>
              {o.production_locked_at && status === "paid" && (
                <button type="button"
                  disabled={lockMutation.isPending}
                  onClick={() => lockMutation.mutate(false)}
                  className="inline-flex min-h-11 items-center rounded-lg border border-amber-400/40 px-3 py-2 hover:bg-amber-500/10 disabled:opacity-50">
                  <Unlock className="mr-2 h-4 w-4" /> Remove incorrect production lock
                </button>
              )}
            </div>
          ) : !physicalFulfilment ? (
            <div data-testid="nonphysical-order-actions" className="space-y-3 text-xs text-muted-foreground">
              <p>{MERCHANT_ORDER_KIND_COPY[presentationKind].explanation}</p>
              <p>
                No parcel, packing, manufacturing or shipping actions are offered.
                Confirm entitlement or delivery state in the owning system before intervening.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link to="/admin/payments" className="min-h-11 inline-flex items-center rounded-lg border border-border px-3 text-foreground hover:border-emerald-500/50">
                  Payment and refund review
                </Link>
                <Link to="/admin/store/audit-trail" className="min-h-11 inline-flex items-center rounded-lg border border-border px-3 text-foreground hover:border-emerald-500/50">
                  Audit trail
                </Link>
              </div>
            </div>
          ) : (
          <>
          <OrderShippingAssignment key={id+":"+actor+":"+actorRevision} order={o} rates={rates??[]} pending={shipMut.isPending||statusMut.isPending||cancelMutation.isPending||refundMut.isPending} onSave={v=>shipMut.mutateAsync(v)}/>
          <OrderActions
            status={status}
            order={o}
            rates={rates ?? []}
            onAction={(action, payload) => {
              if (action === "status") statusMut.mutate(payload as any);
              else if (action === "cancel")
                cancelMutation.mutate({ ...(payload as any), restock: restockOnReverse });
              else if (action === "refund")
                refundMut.mutate({ ...(payload as any), restock: restockOnReverse });
              else if (action === "record_refund") recordRefundMut.mutate(payload as any);
            }}
            pending={statusMut.isPending || shipMut.isPending || cancelMutation.isPending || refundMut.isPending || recordRefundMut.isPending}
            canRefund={canRefund}
            paymentProvider={payments?.find((p: any) => p.status === "succeeded" || p.status === "refunded")?.provider ?? payments?.[0]?.provider ?? null}
          />
          </>
          )}
        </Section>

        {/* Customer */}
        <Section icon={<User className="h-4 w-4" />} title="Customer">
          <div className="space-y-1 text-sm text-foreground/80">
            <p>{o.shipping_name}</p>
            {o.customer_name && !o.shipping_name && <p>{o.customer_name}</p>}
            {o.shipping_phone && <p className="text-muted-foreground">{o.shipping_phone}</p>}
            {o.guest_email ? (
              <p className="text-muted-foreground">{o.guest_email} (guest)</p>
            ) : o.customer_email ? (
              <p className="text-muted-foreground">{o.customer_email} (member)</p>
            ) : (
              <p className="text-amber-200">No email on file</p>
            )}
            <p className="text-xs text-muted-foreground">
              {[o.shipping_address, o.shipping_city, o.shipping_postcode, o.shipping_country]
                .filter(Boolean)
                .join(", ")}
            </p>
            <div className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
              <span>Member Tier:</span>
              <span className="font-semibold uppercase text-emerald-400">
                {o.member_tier_snapshot ?? "free"}
              </span>
              {(o.member_discount_pct ?? 0) > 0 && (
                <span>({o.member_discount_pct}% discount applied)</span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {o.user_id && (
                <Link
                  to="/dm/$userId"
                  params={{ userId: o.user_id }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/25"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Message customer
                </Link>
              )}
              {mailtoLink(o.guest_email ?? o.customer_email, o.id) && (
                <button
                  type="button"
                  data-testid="admin-order-email-composer-btn"
                  onClick={() => setEmailComposerOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/20"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email customer
                </button>
              )}
              <OrderEmailComposerModal
                open={emailComposerOpen}
                onClose={() => setEmailComposerOpen(false)}
                orderId={o.id}
                customerEmail={String(o.guest_email ?? o.customer_email ?? "")}
                customerName={o.shipping_address?.full_name ?? o.shipping_address?.name ?? null}
                orderStatus={o.status}
                totalDisplay={
                  typeof o.total_cents === "number"
                    ? `${o.currency ?? "MYR"} ${(o.total_cents / 100).toFixed(2)}`
                    : null
                }
                onResendOfficialReceipt={async () => {
                  await resendOrderReceiptAdmin({ data: { orderId: o.id } } as any);
                }}
              />
            </div>
          </div>
        </Section>

        {/* Items */}
        <Section icon={<Package className="h-4 w-4" />} title="Items">
          <ul className="space-y-2">
            {(o.order_items ?? []).map((it: any) => (
              <li
                key={it.id}
                className="flex flex-col gap-3 rounded-lg bg-emerald-500/5 p-3 text-sm text-foreground/80 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0">
                  {it.quantity}× {it.product_title}
                  {it.variant_label ? ` (${it.variant_label})` : ""}
                  {it.customer_input_snapshot?.display?.map((part: any) => (
                    <span key={part.id} className="block break-words text-xs text-amber-200">
                      {part.label}: {part.value}
                    </span>
                  ))}
                  {it.product_kind_verified !== true && <p className="mt-1 text-xs text-amber-200">Item type is not verified. Review the recorded order before performing physical fulfilment.</p>}
                  {it.product_kind === "physical" && it.product_kind_verified === true && it.manufacturing_tracked !== true && <p className="mt-1 text-xs text-muted-foreground">No tracked manufacturing record. Inspection and restock actions require verified stock history.</p>}
                  {it.product_kind === "physical" && it.product_kind_verified === true && it.manufacturing_tracked === true && (
                    <div className="mt-2 space-y-2 text-xs">
                      <p className="text-muted-foreground">
                        {it.printing_started_at ? "Printing started - never restock" :
                          it.blank_inspected_at ? "Unprinted blank inspected" :
                          "Printing not started"}
                        {it.restock_disposition ? ` · Restock: ${String(it.restock_disposition).replaceAll("_", " ")}` : ""}
                      </p>
                      {it.manufacturing_tracked && !it.printing_started_at && !it.blank_inspected_at &&
                        !it.restock_disposition && ["paid", "packed"].includes(o.status) && (
                          <div className="flex flex-wrap items-center gap-2">
                            {["number_only", "name_number"].includes(
                              it.customer_input_snapshot?.values?.personalization_mode,
                            ) && (
                              <button type="button" disabled={manufacturingMut.isPending}
                                className="min-h-11 rounded border border-amber-400/40 px-3 text-amber-200 disabled:opacity-50"
                                onClick={() => {
                                  if (window.confirm(`Start printing all ${it.quantity} units of this line? This cannot be undone.`)) {
                                    manufacturingMut.mutate({ item_id: it.id, action: "start_printing" });
                                  }
                                }}>Start printing</button>
                            )}
                            <label className="flex min-h-11 items-center gap-2">
                              <input type="checkbox" checked={blankConfirmed[it.id] === true}
                                onChange={(event) => setBlankConfirmed((old) => ({ ...old, [it.id]: event.target.checked }))} />
                              All {it.quantity} units unused, unprinted and inspected sellable
                            </label>
                            <button type="button" disabled={manufacturingMut.isPending || !blankConfirmed[it.id]}
                              className="min-h-11 rounded border border-emerald-400/40 px-3 text-emerald-200 disabled:opacity-50"
                              onClick={() => manufacturingMut.mutate({ item_id: it.id, action: "inspect_blank",
                                unused: true, unprinted: true, sellable: true })}>
                              Record inspection
                            </button>
                          </div>
                        )}
                    </div>
                  )}
                </div>
                <span className="shrink-0">{money(it.unit_price_cents * it.quantity, o.currency)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-1 text-xs text-muted-foreground">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{money(o.subtotal_cents, o.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span>Shipping</span>
              <span>{money(o.shipping_cents, o.currency)}</span>
            </div>
            {(o.member_discount_cents ?? 0) > 0 && (
              <div className="flex justify-between text-green-400">
                <span>Member discount ({o.member_discount_pct}%)</span>
                <span>-{money(o.member_discount_cents, o.currency)}</span>
              </div>
            )}
            {(o.reward_amount_cents ?? 0) > 0 && (
              <div className="flex justify-between text-green-400">
                <span>Reward</span>
                <span>-{money(o.reward_amount_cents, o.currency)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-border pt-1 text-sm text-foreground">
              <span className="font-display">Total</span>
              <span className="font-display">{money(o.total_cents, o.currency)}</span>
            </div>
          </div>
        </Section>

        {/* Payment */}
        <Section icon={<CreditCard className="h-4 w-4" />} title="Payment">
          {payments.length === 0 ? (
            <p className="text-xs text-muted-foreground">No payments recorded.</p>
          ) : (
            <ul className="space-y-2">
              {payments.map((p: any) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-500/5 p-3 text-xs text-foreground/80"
                >
                  <div>
                    <p className="font-display tracking-widest text-muted-foreground">
                      {paymentInstrumentPresentation(p.provider,p.verified_method_code).provider} · {money(p.amount_cents, p.currency)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {paymentInstrumentPresentation(p.provider,p.verified_method_code).instrument} · {(p.provider === "duitnow" && p.receipt_url ? "receipt attached" : p.provider_ref) ??
                        "no ref"}{" "}
                      · {new Date(p.created_at).toLocaleString()}
                    </p>
                    {p.receipt_url && (
                      <a
                        href={p.receipt_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open full DuitNow receipt"
                        className="group mt-2 inline-flex items-center gap-2 rounded-lg border border-border bg-card p-1.5 ring-1 ring-emerald-900/40 hover:ring-emerald-400/40"
                      >
                        <img
                          src={p.receipt_url}
                          alt="DuitNow payment receipt"
                          loading="lazy"
                          className="h-16 w-16 rounded-md object-cover"
                        />
                        <span className="inline-flex items-center gap-1 pr-2 text-[10px] uppercase tracking-widest text-muted-foreground group-hover:text-foreground">
                          <ExternalLink className="h-3 w-3" />
                          View proof
                        </span>
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canRefund && (p.provider === "duitnow" || p.provider === "whatsapp") && p.status === "pending_review" && (() => {
                      const isDuitNow = p.provider === "duitnow";
                      const railLabel = isDuitNow ? "DuitNow" : "WhatsApp";
                      const missingProof = isDuitNow && !p.receipt_url;
                      return (
                        <button
                          onClick={() => {
                            if (missingProof) {
                              toast.error("No receipt attached — verify proof before approving");
                              return;
                            }
                            // Money mutation behind an explicit confirm: a slip
                            // here marks real money approved and the order paid.
                            if (
                              !window.confirm(
                                `Approve this ${railLabel} payment and mark order ${o.id.slice(0, 8)} as PAID? This records a payment approval.`,
                              )
                            ) {
                              return;
                            }
                            approveReceiptMut.mutate(p.id);
                          }}
                          disabled={approveReceiptMut.isPending || missingProof}
                          title={missingProof ? "Awaiting receipt upload" : `Approve ${railLabel} payment and mark order paid`}
                          className="inline-flex items-center gap-1 rounded-lg bg-green-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-green-200 ring-1 ring-green-400/30 hover:bg-green-500/30 disabled:opacity-40"
                        >
                          <BadgeCheck className="h-3.5 w-3.5" />
                          Approve {railLabel}
                        </button>
                      );
                    })()}
                    <select
                      value={p.status}
                      onChange={(e) => {
                        const next = e.target.value;
                        // Every option in this dropdown rewrites money state
                        // (succeeded fabricates a paid order, refunded reverses
                        // commission and optionally restocks). A slip must not
                        // fire it — require an explicit confirm and reset the
                        // select when the operator backs out.
                        if (
                          !window.confirm(
                            `Change payment ${p.id.slice(0, 8)} from "${p.status}" to "${next}"? This rewrites money state and notifies the customer.`,
                          )
                        ) {
                          e.target.value = p.status;
                          return;
                        }
                        paymentMut.mutate({
                          id: p.id,
                          status: next,
                          // Restock only travels with a refund; ignored otherwise.
                          restock: next === "refunded" ? restockOnReverse : undefined,
                        });
                      }}
                      disabled={paymentMut.isPending || p.status === "succeeded" || p.status === "refunded"}
                      title={p.status === "succeeded" || p.status === "refunded" ? "Verified money state is locked; use the refund workflow" : "Update an unverified payment"}
                      className="rounded-lg border border-border bg-card px-2 py-1 text-xs text-foreground"
                    >
                      {[...new Set([p.status, ...PAYMENT_STATUSES])].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <DigitalDownloadsSection orderId={id} />

        {/* Notes */}
        <Section icon={<StickyNote className="h-4 w-4" />} title="Notes">
          {d.notesState==="unavailable"?<div role="alert" className="space-y-2 text-xs text-amber-200"><p>Order notes are unavailable. Refresh before adding a new note.</p><button type="button" disabled={isFetching} onClick={()=>void refetch({cancelRefetch:false})} className="min-h-11 rounded border border-border px-3">{isFetching?"Checking notes…":"Refresh notes"}</button></div>:<OrderNotes
            notes={notes}
            key={id+":"+actor+":"+actorRevision}
            onAdd={(body, isInternal, operationId) =>
              noteMut.mutateAsync({ order_id: id, operation_id: operationId, body, is_internal: isInternal })
            }
            pending={noteMut.isPending}
          />}
        </Section>
      </div>
    </div>
  );
}

/**
 * Spec 015 T023 / FR-C04 — digital download rights for this order.
 * Hidden when the order has no entitlements (physical-only orders stay clean).
 * Revoke is per-grant, staff-confirmed and audited; the download route already
 * answers 410 for revoked rows. Resend re-sends the receipt (with the library
 * section) to the order's own email under a fresh idempotency key, audited.
 */
function DigitalDownloadsSection({ orderId }: { orderId: string }) {
  const queryClient = useQueryClient();
  const listFn = useServerFn(listOrderEntitlementsAdmin);
  const revokeFn = useServerFn(revokeOrderEntitlementAdmin);
  const resendFn = useServerFn(resendOrderReceiptAdmin);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["order-entitlements", orderId],
    queryFn: () => listFn({ data: { orderId } }),
  });
  const revokeMut = useMutation({
    mutationFn: (vars: { entitlementId: string }) => revokeFn({ data: vars }),
    onSuccess: () => {
      toast.success("Download access revoked");
      queryClient.invalidateQueries({ queryKey: ["order-entitlements", orderId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Revoke failed"),
  });
  const resendMut = useMutation({
    mutationFn: () => resendFn({ data: { orderId } }),
    onSuccess: () => toast.success("Receipt re-sent"),
    onError: (e: any) => toast.error(e?.message ?? "Resend failed"),
  });
  const rows = (data ?? []) as any[];
  if (!isLoading && !isError && rows.length === 0) return null;
  return (
    <Section icon={<Download className="h-4 w-4" />} title="Digital downloads">
      <div className="mb-3">
        <button
          type="button"
          onClick={() => {
            if (
              !window.confirm(
                "Re-send the order receipt (with the library link) to the customer? This sends a real email.",
              )
            ) {
              return;
            }
            resendMut.mutate();
          }}
          disabled={resendMut.isPending}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-sky-200 ring-1 ring-sky-400/30 hover:bg-sky-500/30 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
          Resend receipt
        </button>
      </div>
      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading download rights…</p>
      ) : isError ? (
        <p className="text-xs text-rose-300">Could not load download rights.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r: any) => (
            <li
              key={r.id}
              className="flex items-center gap-3 rounded-xl border border-border px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground">
                  {r.products?.title ?? "Digital product"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {r.status}
                  {r.status === "revoked" && r.revoked_reason ? ` — ${r.revoked_reason}` : ""} ·{" "}
                  {r.downloads_used ?? 0} downloads
                </p>
              </div>
              {r.status === "active" && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Revoke this download grant? The buyer immediately loses access.",
                      )
                    ) {
                      return;
                    }
                    revokeMut.mutate({ entitlementId: r.id });
                  }}
                  disabled={revokeMut.isPending}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-rose-200 ring-1 ring-rose-400/30 hover:bg-rose-500/30 disabled:opacity-40"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-6 rounded-2xl border border-border bg-card p-5">
      <div className="mb-3 flex items-center gap-2 text-muted-foreground">
        {icon}
        <h2 className="font-display text-xs uppercase tracking-widest">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function TimelineEntry({
  status,
  at,
  tracking,
}: {
  status: string;
  at: string;
  tracking?: string | null;
}) {
  return (
    <div className="flex items-start gap-3 text-xs">
      <div className="mt-1 h-2 w-2 flex-shrink-0 rounded-full bg-emerald-500/60" />
      <div>
        <p className="text-foreground/80">
          {status}
          {tracking ? ` — Tracking: ${tracking}` : ""}
        </p>
        <p className="text-[11px] text-muted-foreground">{new Date(at).toLocaleString()}</p>
      </div>
    </div>
  );
}
