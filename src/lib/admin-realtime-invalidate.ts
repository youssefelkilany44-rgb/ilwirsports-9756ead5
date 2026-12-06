/**
 * R162: Shared admin commerce & telemetry query invalidator + centralized
 * AdminRealtimeCoordinator hook mounted once in AdminShell.
 *
 * Coalesces rapid DB changes (200ms debounce) so /admin KPIs, /admin/orders,
 * /admin/store StoreTodayStrip, /admin/store/analytics, /admin/payments, and
 * /admin/memberships all update in real time without redundant refetches.
 */
import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";

export const ADMIN_COMMERCE_QUERY_KEYS = [
  ["admin-orders"],
  ["admin-analytics"],
  // Mission Control's consolidated reads (#384). Without these, orders/
  // payments/refund changes stopped refreshing the dashboard KPIs in real
  // time when the bootstrap was batched under new keys.
  ["admin-dashboard-kpis"],
  ["admin-dashboard-activity"],
  ["admin", "store", "today"],
  ["store-analytics"],
  ["admin-payments-stream"],
  ["payment-telemetry-counters"],
  ["admin-manual-review-queue"],
  ["store-live-view-v1"],
  ["merchant-store-work-count"],
] as const;

export function invalidateAdminCommerceQueries(qc: QueryClient): void {
  for (const queryKey of ADMIN_COMMERCE_QUERY_KEYS) {
    void qc.invalidateQueries({ queryKey: [...queryKey] });
  }
}

export function useAdminRealtimeCoordinator(enabled = true): void {
  const qc = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let degradedInterval: ReturnType<typeof setInterval> | null = null;

    const scheduleInvalidate = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        invalidateAdminCommerceQueries(qc);
      }, 200);
    };

    const startDegradedPoll = () => {
      if (degradedInterval) return;
      degradedInterval = setInterval(() => {
        if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
        invalidateAdminCommerceQueries(qc);
      }, 15_000);
    };

    const stopDegradedPoll = () => {
      if (degradedInterval) {
        clearInterval(degradedInterval);
        degradedInterval = null;
      }
    };

    const close = createSafeChannel(
      "admin:commerce-coordinator",
      (ch) => {
        ch.on("postgres_changes", { event: "*", schema: "public", table: "orders" }, scheduleInvalidate);
        ch.on("postgres_changes", { event: "*", schema: "public", table: "payments" }, scheduleInvalidate);
        ch.on("postgres_changes", { event: "*", schema: "public", table: "refund_requests" }, scheduleInvalidate);
        ch.on("postgres_changes", { event: "*", schema: "public", table: "memberships" }, () => {
          scheduleInvalidate();
          void qc.invalidateQueries({ queryKey: ["admin-memberships"] });
        });
        ch.on("postgres_changes", { event: "*", schema: "public", table: "membership_billing_intents" }, scheduleInvalidate);
      },
      (status) => {
        if (status === "SUBSCRIBED") {
          stopDegradedPoll();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          startDegradedPoll();
        }
      },
    );

    return () => {
      if (timer) clearTimeout(timer);
      stopDegradedPoll();
      close();
    };
  }, [enabled, qc]);
}
