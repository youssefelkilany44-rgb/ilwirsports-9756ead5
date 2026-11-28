/**
 * DB-load (phase C, 2026-09-30) — client polling / refetch guards.
 *
 * Pins the client-side load reductions without changing rendered UI:
 *  - TopBar no longer recounts unread on pathname change / focus / visibility
 *  - ReceiptStatusIndicator shares an actor-scoped receipt query and updates
 *    from account change signals, not per-row polling
 *  - CinematicPaymentStage polling is a 60s safety net, off when hidden or
 *    terminal, sharing the realtime-invalidated my-payment key
 *  - BoostBanner + BoostDetailsCard share one 5-min, foreground-only query
 *  - sports catalogue / home feed / feature flags stale windows
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const receiptFn = vi.hoisted(() => vi.fn());
const boostFn = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/payment-debug.functions", () => ({ getOrderReceiptStatus: receiptFn }));
vi.mock("@/lib/store-boosts.functions", () => ({ getMyActiveBoost: boostFn }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u1" }, loading: false, authConfirmed: true, actorRevision: 1 }) }));
vi.mock("@/lib/auth-lapse",()=>({useIsAuthLapsed:()=>false}));
vi.mock("@/lib/auth-boot",()=>({authBoot:{getState:()=>({user:{id:"u1"},session:{user:{id:"u1"},access_token:"fixture"},authConfirmed:true,actorRevision:1})}}));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (k: string) => k }) }));
vi.mock("@/lib/payments-flow.functions", () => ({
  choosePayAtVenue: vi.fn(),
  decidePayment: vi.fn(),
  getMyPayment: vi.fn(),
  requestRefund: vi.fn(),
  submitReceipt: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  ReceiptStatusIndicator,
  RECEIPT_POLL_MS,
  receiptPollInterval,
} from "@/components/ReceiptStatusIndicator";
import { MY_ACTIVE_BOOST_POLL_MS, useMyActiveBoost } from "@/components/store/BoostBanner";
import { SPORTS_CATALOG_STALE_MS } from "@/lib/sports-catalog";
import {
  paymentPollInterval,
  PAYMENT_SAFETY_POLL_MS,
} from "@/components/sessions/CinematicPaymentStage";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

let qc: QueryClient;
const Wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={qc}>{children}</QueryClientProvider>
);
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  receiptFn.mockReset();
  boostFn.mockReset();
});
afterEach(() => {
  cleanup();
  qc.clear();
  vi.useRealTimers();
});

describe("TopBar unread badge", () => {
  const src = read("src/components/layout/TopBar.tsx");
  it("does not recount on pathname change, focus or visibilitychange", () => {
    expect(src).not.toMatch(/useRouterState/);
    expect(src).not.toMatch(/\[pathname/);
    expect(src).not.toMatch(/addEventListener\("focus"/);
    expect(src).not.toMatch(/addEventListener\("visibilitychange"/);
    expect(src).not.toMatch(/refetch\(\)/);
  });
  it("still renders from the canonical hook with the same badge semantics", () => {
    expect(src).toContain("useUnreadNotifications()");
    expect(src).toContain('unreadCount > 9 ? "9+" : unreadCount');
  });
  it("the hook exposes one shared key with a 60s stale window and no focus refetch", () => {
    const hook = read("src/hooks/use-unread-notifications.ts");
    expect(hook).toContain('["unread-notifications", userId ?? null]');
    expect(hook).toMatch(/UNREAD_NOTIFICATIONS_STALE_MS = 60_000/);
    expect(hook).toMatch(/refetchOnWindowFocus: false/);
    expect(hook).not.toMatch(/setInterval/);
  });
});

describe("ReceiptStatusIndicator polling", () => {
  const ORDER = "11111111-1111-4111-8111-111111111111";
  const row = (payment_status: string | null, order_status = "pending") => ({
    order_id: ORDER,
    order_status,
    payment_status,
    payment_provider: "hitpay",
    receipt_reference: ORDER,
  });

  it("interval is 30s while pending and false once terminal", () => {
    expect(RECEIPT_POLL_MS).toBe(30_000);
    expect(receiptPollInterval(undefined)).toBe(30_000);
    expect(receiptPollInterval(row("pending"))).toBe(30_000);
    expect(receiptPollInterval(row(null, "pending_review"))).toBe(30_000);
    for (const s of ["succeeded", "paid", "failed", "cancelled"]) {
      expect(receiptPollInterval(row(s))).toBe(false);
    }
    expect(receiptPollInterval(row(null, "paid"))).toBe(false);
  });

  it("does not imply bank confirmation for an unpaid order with no payment attempt", async () => {
    receiptFn.mockResolvedValue({...row(null),payment_provider:null,provider_ref:null});
    const view=render(<ReceiptStatusIndicator orderId={ORDER}/>,{wrapper:Wrapper});
    await advance(1);
    expect(view.getByText("Your order is awaiting payment.")).toBeTruthy();
    expect(view.queryByText(/being confirmed by your bank/i)).toBeNull();
  });
  it("shows receipt review as review, not bank confirmation", async () => {
    receiptFn.mockResolvedValue({...row("pending_review","pending_review"),payment_provider:"duitnow"});
    const view=render(<ReceiptStatusIndicator orderId={ORDER}/>,{wrapper:Wrapper});
    await advance(1);
    expect(view.getByText(/Your receipt is awaiting review/)).toBeTruthy();
    expect(view.queryByText(/being confirmed by your bank/i)).toBeNull();
  });

  it("never periodically polls and refetches when the owner-scoped key is invalidated", async () => {
    receiptFn
      .mockResolvedValueOnce(row("pending"))
      .mockResolvedValueOnce(row("succeeded", "paid"))
      .mockResolvedValue(row("succeeded", "paid"));
    const view = render(<ReceiptStatusIndicator orderId={ORDER} />, { wrapper: Wrapper });
    await advance(1);
    expect(receiptFn).toHaveBeenCalledTimes(1);
    expect(view.getByText("Awaiting payment")).toBeTruthy();

    // Old 6s cadence must not fire.
    await advance(6_000);
    expect(receiptFn).toHaveBeenCalledTimes(1);

    await advance(RECEIPT_POLL_MS);
    expect(receiptFn).toHaveBeenCalledTimes(1);
    await act(async()=>{await qc.invalidateQueries({queryKey:["purchase-receipt","u1",1,ORDER]});});
    await advance(1);
    expect(receiptFn).toHaveBeenCalledTimes(2);
    expect(view.getByText("Payment received")).toBeTruthy();

    // Terminal → no more polling.
    await advance(RECEIPT_POLL_MS * 5);
    expect(receiptFn).toHaveBeenCalledTimes(2);
  });

  it("polling is foreground-only", () => {
    expect(read("src/components/ReceiptStatusIndicator.tsx")).toMatch(/refetchIntervalInBackground: false/);
  });
});

describe("CinematicPaymentStage safety-net polling", () => {
  it("60s interval, off when hidden or terminal", () => {
    expect(PAYMENT_SAFETY_POLL_MS).toBe(60_000);
    expect(paymentPollInterval(null)).toBe(60_000);
    expect(paymentPollInterval("pending")).toBe(60_000);
    expect(paymentPollInterval("reupload_requested")).toBe(60_000);
    for (const s of ["approved", "rejected", "refunded"]) expect(paymentPollInterval(s)).toBe(false);
    const spy = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    expect(paymentPollInterval("pending")).toBe(false);
    spy.mockRestore();
  });

  it("shares the route's realtime-invalidated my-payment key and never polls in background", () => {
    const src = read("src/components/sessions/CinematicPaymentStage.tsx");
    expect(src).toContain('queryKey: ["my-payment", sessionId, uid ?? undefined]');
    expect(src).not.toMatch(/refetchInterval: 12_000/);
    expect(src).toMatch(/refetchIntervalInBackground: false/);
    const route = read("src/routes/sessions.$sessionId.tsx");
    expect(route).toContain('queryKey: ["my-payment", sessionId, me.id]');
  });
});

describe("Active boost query", () => {
  it("banner + details card share ONE request with a 5-min foreground poll", async () => {
    boostFn.mockResolvedValue(null);
    renderHook(() => [useMyActiveBoost(), useMyActiveBoost()], { wrapper: Wrapper });
    await advance(1);
    expect(boostFn).toHaveBeenCalledTimes(1);
    await advance(60_000);
    expect(boostFn).toHaveBeenCalledTimes(1);
    await advance(MY_ACTIVE_BOOST_POLL_MS);
    expect(boostFn).toHaveBeenCalledTimes(2);
    expect(MY_ACTIVE_BOOST_POLL_MS).toBe(300_000);
  });

  it("both components consume the shared hook; no forced focus refetch", () => {
    const banner = read("src/components/store/BoostBanner.tsx");
    const card = read("src/components/store/BoostDetailsCard.tsx");
    expect(banner).toMatch(/refetchIntervalInBackground: false/);
    expect(banner).not.toMatch(/refetchInterval: 60_000/);
    // The focus/visibility resync only moves the local clock (021 T052 / PIP 09-08:
    // a failed read is surfaced, never silently retried). Extract that effect and
    // assert it performs no network call.
    const resyncEffect = banner.slice(banner.indexOf("const resync = () => setNow"));
    const resyncBody = resyncEffect.slice(0, resyncEffect.indexOf("}, []);"));
    expect(resyncBody).not.toMatch(/refetch|invalidate/);
    // Every refetch() in the banner is the user's own retry click — never automatic.
    const refetchCalls = banner.match(/refetch\(\)/g) ?? [];
    const userRetries = banner.match(/onRetry=\{\(\) => void refetch\(\)\}/g) ?? [];
    expect(refetchCalls).toHaveLength(userRetries.length);
    expect(userRetries.length).toBeGreaterThan(0);
    expect(card).toContain("useMyActiveBoost()");
    expect(card).not.toMatch(/useQuery\(/);
  });
});

describe("stale windows", () => {
  it("sports catalogue is fresh for 30 minutes and ignores window focus", () => {
    expect(SPORTS_CATALOG_STALE_MS).toBe(30 * 60_000);
    const hook = read("src/hooks/use-sports-catalog.ts");
    expect(hook).toMatch(/refetchOnWindowFocus: false/);
    expect(hook).toMatch(/throwOnError: false/);
  });

  it("home feed query: 5 min stale, no focus refetch", () => {
    const src = read("src/routes/_tabs.index.tsx");
    const q = src.slice(src.indexOf('queryKey: ["home-feed"]'));
    const opts = q.slice(0, q.indexOf("placeholderData"));
    expect(opts).toMatch(/staleTime: 5 \* 60_000/);
    expect(opts).toMatch(/refetchOnWindowFocus: false/);
  });

  it("feature flags: no unfiltered realtime channel, 10-min stale + focus refetch", () => {
    const src = read("src/lib/feature-flags.tsx");
    expect(src).not.toMatch(/createSafeChannel|postgres_changes|feature_flags_rt/);
    expect(src).toMatch(/FEATURE_FLAGS_STALE_MS = 10 \* 60_000/);
    expect(src).toMatch(/staleTime: FEATURE_FLAGS_STALE_MS/);
    expect(src).toMatch(/refetchOnWindowFocus: true/);
  });
});
