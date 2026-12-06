import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpRight } from "lucide-react";
import { getStoreToday } from "@/lib/store-admin.functions";
import { needsAttention, type StoreToday } from "@/lib/store-today";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { BUSINESS_TIME_ZONE_LABEL } from "@/lib/business-day";

/**
 * TODAY — the first thing on /admin/store.
 *
 * The overview opened on an inventory count and a grid of tiles that link to
 * other tiles. Both are useful; neither tells the owner whether anything
 * happened overnight or whether anything is waiting on them, which is the only
 * question they have at 8am.
 *
 * Two rows, in that order. Money that landed, then work that is owed. The work
 * row is only loud when it is real — a red badge on a zero is how an operator
 * learns to ignore red badges.
 */

function money(cents: number | null, currency: string): string {
  if (cents === null) return "Unverified";
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

type TileProps = {
  label: string;
  value: string;
  to: string;
  search?: Record<string, string>;
  hint?: string;
  urgent?: boolean;
};

function Tile({ label, value, to, search, hint, urgent }: TileProps) {
  return (
    <Link
      to={to as any}
      search={search as any}
      className={`group relative flex min-h-[86px] flex-col justify-between rounded-2xl border p-4 transition ${
        urgent
          ? "border-red-400/40 bg-red-500/[0.06] hover:border-red-400/70"
          : "border-border bg-card/60 hover:border-emerald-400/40"
      }`}
    >
      <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {urgent && <AlertTriangle className="h-3 w-3 text-red-300" aria-hidden />}
        {label}
      </span>
      <span
        className={`font-display text-2xl font-bold tabular-nums ${
          urgent ? "text-red-200" : "text-foreground"
        }`}
      >
        {value}
      </span>
      {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
      <ArrowUpRight
        className="absolute right-3 top-3 h-3.5 w-3.5 text-muted-foreground opacity-0 transition group-hover:opacity-100"
        aria-hidden
      />
    </Link>
  );
}

export function StoreTodayStrip() {
  const fetchToday = useServerFn(getStoreToday);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin", "store", "today"],
    queryFn: () => fetchToday(),
    staleTime: 60_000,
  });
  const today = data as StoreToday | undefined;

  return (
    <div className="px-6 pt-6 md:px-10">
      <StoreAdminSurfaceState
        surfaceId="admin-store-today"
        surfaceName="Today"
        isLoading={isLoading}
        error={error}
        isEmpty={!today}
        emptyTitle="Today is unavailable"
        emptyMessage="The orders summary could not be read."
        onRetry={() => refetch()}
        skeleton={
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="min-h-[86px] animate-pulse rounded-2xl border border-border bg-card/60 p-4"
              />
            ))}
          </div>
        }
      >
        {today && (
          <>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.18em] text-muted-foreground">
                Today
              </h2>
              <span className="text-[11px] text-muted-foreground">{today.date} · {BUSINESS_TIME_ZONE_LABEL}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Tile
                label="Paid order value today"
                value={money(today.paidTodayCents, today.currency)}
                hint={`${today.ordersPaidToday} known-mode orders; not captured revenue`}
                to="/admin/orders"
              />
              <Tile
                label="Paid order value · 7 days"
                value={money(today.paidWeekCents, today.currency)}
                to="/admin/store/analytics"
              />
              <Tile
                label="To dispatch"
                value={String(today.awaitingDispatch)}
                hint={
                  today.late > 0
                    ? `${today.late} past the 48h deadline`
                    : today.dueSoon > 0
                      ? `${today.dueSoon} due within 12h`
                      : "all within deadline"
                }
                to="/admin/orders"
                urgent={today.late > 0}
              />
              <Tile
                label="Refunds asked"
                value={String(today.refundRequests)}
                to="/admin/orders"
                urgent={today.refundRequests > 0}
              />
              <Tile
                label="Payments failed"
                value={String(today.failedPayments)}
                to="/admin/payments-health"
                urgent={today.failedPayments > 0}
              />
              <Tile
                label="Unpaid"
                value={String(today.pendingPayment)}
                hint="started, never paid"
                to="/admin/orders"
              />
              {today.sandboxOrders > 0 && (
                <p className="col-span-full text-[11px] text-muted-foreground">
                  {today.sandboxOrders} sandbox test order{today.sandboxOrders === 1 ? "" : "s"} not counted above.
                </p>
              )}
            </div>
            {!needsAttention(today) && (
              <p className="mt-3 text-[11.5px] text-muted-foreground">
                Nothing is waiting on you. Every paid order is inside its dispatch deadline.
              </p>
            )}
          </>
        )}
      </StoreAdminSurfaceState>
    </div>
  );
}
