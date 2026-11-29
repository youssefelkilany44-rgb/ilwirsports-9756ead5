import { useState, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { RefreshCw, Eye, CreditCard } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { orderPaymentMode } from "@/lib/payment-mode";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface TransactionRow {
  id: string;
  created_at: string;
  amount_cents: number;
  currency: string;
  provider: string;
  provider_ref: string | null;
  order_id: string | null;
  session_id: string | null;
  status: "pending" | "succeeded" | "failed" | "refunded" | "pending_review";
  receipt_confidence: string | null;
  receipt_status: string | null;
  receipt_ocr?: Record<string, unknown> | null;
  user_id: string | null;
  orders?: {
    id: string;
    status: string;
    member_tier_snapshot: string | null;
    shipping_name: string | null;
    payment_mode?: string | null;
  } | null;
}

export interface TransactionStreamProps {
  activeMode?: "sandbox" | "live";
}

type StatusFilterOption =
  | "all"
  | "pending"
  | "pending_review"
  | "succeeded"
  | "failed"
  | "refunded";

const PAGE_SIZE = 50;

function formatMoney(cents: number, currency = "MYR"): string {
  const amount = (cents / 100).toFixed(2);
  return `${currency} ${amount}`;
}

type ModeFilterOption = "all" | "live" | "sandbox";

export function resolveRowMode(row: Pick<TransactionRow, "provider" | "orders">): {
  label: string;
  mode: "live" | "sandbox" | "free" | "unknown";
  className: string;
} {
  const rawMode = String((row.orders as any)?.payment_mode ?? "").toLowerCase();
  if (rawMode === "free") {
    return {
      label: "FREE",
      mode: "free",
      className: "border-sky-500/30 bg-sky-500/10 text-sky-300",
    };
  }
  const mode = orderPaymentMode(row.orders);
  if (mode === "live") {
    return {
      label: "LIVE",
      mode: "live",
      className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
    };
  }
  if (mode === "sandbox") {
    return {
      label: "SANDBOX",
      mode: "sandbox",
      className: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    };
  }
  return {
    label: row.provider !== "hitpay" ? "MANUAL" : "UNKNOWN",
    mode: "unknown",
    className: "border-border/60 bg-surface-2 text-muted-foreground",
  };
}

export function TransactionStream(props: TransactionStreamProps) {
  const { user, session, authConfirmed, loading, actorRevision } = useAuth();
  if (loading || !authConfirmed || !user || !session || session.user.id !== user.id)
    return <p role="status">Confirming transaction viewer session...</p>;
  const scope = user.id + ":" + actorRevision;
  return <TransactionStreamForActor key={scope} {...props} scope={scope} />;
}
function TransactionStreamForActor({
  activeMode,
  scope,
}: TransactionStreamProps & { scope: string }) {
  // Keep compatibility with existing callers; historical labels come from stored order data.
  void activeMode;
  const qc = useQueryClient();
  const [limit, setLimit] = useState<number>(PAGE_SIZE);
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>("all");
  const [modeFilter, setModeFilter] = useState<ModeFilterOption>("all");
  const [flashedRowIds, setFlashedRowIds] = useState<Set<string>>(new Set());
  const [selectedTx, setSelectedTx] = useState<TransactionRow | null>(null);

  const queryKey = useMemo(
    () => ["admin-payments-stream", scope, limit, statusFilter],
    [scope, limit, statusFilter],
  );

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey,
    queryFn: async () => {
      let q = supabase
        .from("payments")
        .select(
          "id, created_at, amount_cents, currency, provider, provider_ref, order_id, session_id, status, receipt_confidence, receipt_status, receipt_ocr, user_id, orders:order_id(id, status, member_tier_snapshot, shipping_name, payment_mode)",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .range(0, limit - 1);

      if (statusFilter !== "all") {
        q = q.eq("status", statusFilter);
      }

      const { data: rows, error, count } = await q;
      if (error) {
        console.warn("[TransactionStream] stream fetch note", error.message);
        throw error;
      }

      return {
        items: (rows ?? []) as unknown as TransactionRow[],
        totalCount: count ?? 0,
      };
    },
    refetchInterval: false,
    staleTime: 0,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    throwOnError: false,
    retry: false,
    placeholderData: undefined,
  });

  // Realtime subscription via createSafeChannel on channel `admin:payments` (T024)
  useEffect(() => {
    const cleanup = createSafeChannel(
      "admin:payments",
      (ch) => {
        ch.on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "payments" },
          (payload) => {
            const newRow = payload.new as { id?: string };
            if (newRow?.id) {
              setFlashedRowIds((prev) => {
                const next = new Set(prev);
                next.add(newRow.id!);
                return next;
              });
              setTimeout(() => {
                setFlashedRowIds((prev) => {
                  const next = new Set(prev);
                  next.delete(newRow.id!);
                  return next;
                });
              }, 1400);
            }
            void qc.invalidateQueries({ queryKey: ["admin-payments-stream", scope] });
          },
        ).on("postgres_changes", { event: "UPDATE", schema: "public", table: "payments" }, () => {
          void qc.invalidateQueries({ queryKey: ["admin-payments-stream", scope] });
        }).on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
          void qc.invalidateQueries({ queryKey: ["admin-payments-stream", scope] });
        });
      },
      (status) => {
        if (status === "SUBSCRIBED") {
          void qc.invalidateQueries({ queryKey: ["admin-payments-stream", scope] });
        }
      },
    );

    return cleanup;
  }, [qc, scope]);

  // A failed permission/data refresh invalidates any open detail selection.
  useEffect(() => {
    if (isError) setSelectedTx(null);
  }, [isError]);
  const rawRows = isError ? [] : (data?.items ?? []);
  const rows = useMemo(() => {
    if (modeFilter === "all") return rawRows;
    return rawRows.filter((row) => resolveRowMode(row).mode === modeFilter);
  }, [rawRows, modeFilter]);
  const totalCount = isError ? 0 : (data?.totalCount ?? 0);
  const hasMore = rawRows.length < totalCount;

  const renderStatusChip = (status: TransactionRow["status"]) => {
    switch (status) {
      case "succeeded":
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Succeeded
          </span>
        );
      case "pending_review":
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-400">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse motion-reduce:animate-none" />
            Pending Review
          </span>
        );
      case "pending":
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
            Pending
          </span>
        );
      case "failed":
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-rose-400">
            Failed
          </span>
        );
      case "refunded":
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-400/30 bg-slate-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-300">
            Refunded
          </span>
        );
      default:
        return (
          <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
      {/* Header and Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-display text-base font-bold text-foreground">
              Live Transaction Stream
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse motion-reduce:animate-none" />
              Realtime
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Streaming ledger for HitPay checkouts, DuitNow transfers, and manual WhatsApp flows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter transactions by payment mode"
            className="flex flex-wrap items-center gap-1 rounded-lg border border-border/60 bg-surface-2 p-1 text-xs"
          >
            {(["all", "live", "sandbox"] as ModeFilterOption[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModeFilter(m)}
                className={cn(
                  "min-h-9 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                  modeFilter === m
                    ? m === "sandbox"
                      ? "bg-amber-500/20 font-semibold text-amber-300"
                      : "bg-emerald-600/20 font-semibold text-emerald-300"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {m === "all" ? "All modes" : m === "live" ? "Live" : "Sandbox"}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border/60 bg-surface-2 p-1 text-xs">
            {(["all", "succeeded", "pending_review", "failed"] as StatusFilterOption[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={cn(
                  "min-h-9 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
                  statusFilter === f
                    ? "bg-emerald-600/20 font-semibold text-emerald-300"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f === "pending_review" ? "Review" : f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="min-h-11 gap-1 px-3 text-xs"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", isFetching && "animate-spin motion-reduce:animate-none")}
            />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Main Stream Area */}
      <div className="mt-4">
        {isLoading ? (
          <div className="py-12 text-center text-xs text-muted-foreground">
            Connecting to real-time transaction feed…
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-center text-xs text-rose-300">
            Failed to stream transactions. Click refresh to retry.
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/70 p-8 text-center text-xs text-muted-foreground">
            No payments found matching filter.
          </div>
        ) : (
          <>
            {/* Desktop Table View: Time · Rail · Mode · Entity · Status · Amount · Action */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-separate border-spacing-0 text-left text-xs">
                <thead>
                  <tr className="border-b border-border/80 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="pb-2.5 pr-3">Time</th>
                    <th className="px-3 pb-2.5">Rail</th>
                    <th className="px-3 pb-2.5">Mode</th>
                    <th className="px-3 pb-2.5">Entity</th>
                    <th className="px-3 pb-2.5">Status</th>
                    <th className="px-3 pb-2.5 text-right">Amount</th>
                    <th className="pb-2.5 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono text-[11px]">
                  {rows.map((row) => {
                    const isFlashed = flashedRowIds.has(row.id);
                    const orderIdShort = row.order_id ? row.order_id.slice(0, 8) : null;
                    const entityLabel = row.session_id
                      ? `Session · ${row.session_id.slice(0, 6)}`
                      : orderIdShort
                        ? `Order #${orderIdShort}`
                        : "Direct";
                    const modeMeta = resolveRowMode(row);

                    return (
                      <tr
                        key={row.id}
                        className={cn(
                          "transition-colors duration-700 hover:bg-white/[0.02]",
                          isFlashed && "bg-emerald-500/15 motion-reduce:transition-none",
                        )}
                      >
                        <td className="py-3 pr-3 text-muted-foreground">
                          {new Date(row.created_at).toLocaleTimeString("en-MY", {
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-sans font-semibold uppercase text-foreground">
                            {row.provider}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-sans">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${modeMeta.className}`}
                          >
                            {modeMeta.label}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-sans text-foreground">
                          <div>
                            <span>{entityLabel}</span>
                            {row.orders?.shipping_name && (
                              <span className="ml-1.5 text-[10px] text-muted-foreground">
                                ({row.orders.shipping_name})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-sans">{renderStatusChip(row.status)}</td>
                        <td className="px-3 py-3 text-right font-bold tabular-nums text-foreground">
                          {formatMoney(row.amount_cents, row.currency)}
                        </td>
                        <td className="py-3 pl-3 text-right font-sans">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Inspect payment ${row.id.slice(0, 8)}`}
                            onClick={() => setSelectedTx(row)}
                            className="h-9 w-9 p-0 text-muted-foreground hover:text-foreground"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Card View (< 640px) */}
            <div className="space-y-3 font-mono text-xs sm:hidden">
              {rows.map((row) => {
                const isFlashed = flashedRowIds.has(row.id);
                const orderIdShort = row.order_id ? row.order_id.slice(0, 8) : null;
                const entityLabel = row.session_id
                  ? `Session · ${row.session_id.slice(0, 6)}`
                  : orderIdShort
                    ? `Order #${orderIdShort}`
                    : "Direct";
                const modeMeta = resolveRowMode(row);

                return (
                  <div
                    key={row.id}
                    className={cn(
                      "rounded-xl border border-white/[0.06] bg-surface-2 p-3 transition-colors duration-700",
                      isFlashed && "bg-emerald-500/15 motion-reduce:transition-none",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(row.created_at).toLocaleString("en-MY", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${modeMeta.className}`}
                        >
                          {modeMeta.label}
                        </span>
                        {renderStatusChip(row.status)}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between font-sans">
                      <div>
                        <p className="text-xs font-semibold uppercase text-foreground">
                          {row.provider} &middot; {entityLabel}
                        </p>
                        {row.orders?.shipping_name && (
                          <p className="text-[10px] text-muted-foreground">
                            {row.orders.shipping_name}
                          </p>
                        )}
                      </div>
                      <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                        {formatMoney(row.amount_cents, row.currency)}
                      </p>
                    </div>

                    <div className="mt-3 flex justify-end border-t border-border/40 pt-2 font-sans">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedTx(row)}
                        className="min-h-11 gap-1 px-3 text-[11px]"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Inspect</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Pagination / Load more */}
      {hasMore && (
        <div className="mt-4 flex justify-center border-t border-border/60 pt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLimit((prev) => prev + PAGE_SIZE)}
            className="min-h-11 px-4 text-xs"
          >
            Load More Transactions ({rows.length} of {totalCount})
          </Button>
        </div>
      )}

      {/* Detail Dialog */}
      <Dialog
        open={!isError && Boolean(selectedTx)}
        onOpenChange={(open) => !open && setSelectedTx(null)}
      >
        <DialogContent className="max-w-lg border-border bg-[#11151D] text-foreground">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <CreditCard className="h-4 w-4 text-emerald-400" />
              <span>Payment Details</span>
            </DialogTitle>
            <DialogDescription className="font-mono text-[11px] text-muted-foreground">
              ID: {selectedTx?.id}
            </DialogDescription>
          </DialogHeader>

          {!isError && selectedTx && (
            <div className="mt-3 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.04] bg-surface-2 p-3 font-mono">
                <div>
                  <span className="text-[10px] text-muted-foreground">Amount:</span>
                  <p className="font-bold text-foreground">
                    {formatMoney(selectedTx.amount_cents, selectedTx.currency)}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground">Status:</span>
                  <div className="mt-0.5">{renderStatusChip(selectedTx.status)}</div>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground">Provider / Mode:</span>
                  <p className="font-semibold uppercase text-foreground">
                    {selectedTx.provider} &middot; {resolveRowMode(selectedTx).label}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground">Created:</span>
                  <p className="text-muted-foreground">
                    {new Date(selectedTx.created_at).toLocaleString("en-MY")}
                  </p>
                </div>
              </div>

              {selectedTx.order_id && (
                <div className="rounded-xl border border-white/[0.04] bg-surface-2 p-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Linked Order
                  </span>
                  <p className="mt-1 font-mono text-xs text-foreground">{selectedTx.order_id}</p>
                  {selectedTx.orders?.shipping_name && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Customer: {selectedTx.orders.shipping_name}
                    </p>
                  )}
                </div>
              )}

              {selectedTx.provider_ref && (
                <div className="rounded-xl border border-white/[0.04] bg-surface-2 p-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Provider Reference
                  </span>
                  <p className="mt-1 break-all font-mono text-xs text-foreground">
                    {selectedTx.provider_ref}
                  </p>
                </div>
              )}

              {selectedTx.receipt_ocr && (
                <div className="rounded-xl border border-white/[0.04] bg-surface-2 p-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    OCR Analysis
                  </span>
                  <pre className="mt-1 max-h-36 overflow-auto rounded bg-black/40 p-2 font-mono text-[10px] text-emerald-300">
                    {JSON.stringify(selectedTx.receipt_ocr, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
