import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { getMyActiveBoost } from "@/lib/store-boosts.functions";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

function formatRemaining(ms: number, t: (key: string, values?: Record<string, string | number>) => string) {
  if (ms <= 0) return t("store.boost.expired");
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  let time = `${secs}s`;
  if (days > 0) time = `${days}d ${hours}h`;
  else if (hours > 0) time = `${hours}h ${mins}m`;
  else if (mins > 0) time = `${mins}m ${secs}s`;
  return t("store.boost.timeLeft", { time });
}

export const MY_ACTIVE_BOOST_KEY = ["my-active-boost"] as const;
/**
 * The boost query is per account (021 T052 / PIP 09-09). A signed-out or switched account never reads another
 * account's cached boost. Prefix invalidation on MY_ACTIVE_BOOST_KEY still reaches every account's entry.
 */
export function myActiveBoostQueryKey(userId: string | null | undefined) {
  return [...MY_ACTIVE_BOOST_KEY, userId ?? "anonymous"] as const;
}
/** PowerUpRail's per-source key; invalidate by this prefix. */
export const STORE_ACTIVE_BOOST_KEY_PREFIX = ["store", "active-boost"] as const;
/** A boost changes on purchase/expiry only; expiry is handled by the local countdown. */
export const MY_ACTIVE_BOOST_POLL_MS = 5 * 60_000;
/** After a paid boost order the grant lands within seconds of the webhook. */
export const BOOST_ACTIVATION_POLL_MS = 5_000;
export const BOOST_ACTIVATION_WINDOW_MS = 2 * 60_000;

/**
 * Phase C — a paid boost is "pending" from the moment its order is confirmed
 * paid until the grant shows up (bounded). While pending, EVERY surface that
 * reads the shared boost query (profile banner, details card) fast-polls, so a
 * shopper who leaves the success page before the webhook grant lands does not
 * stare at a cached "no boost" for the 5-minute background window.
 * sessionStorage so it survives client navigation; no server load when idle.
 */
const BOOST_PENDING_STORAGE_KEY = "ilwir:boost-pending-until";
export const BOOST_PENDING_WINDOW_MS = 3 * 60_000;

export function markBoostPending(now: number = Date.now()) {
  try {
    sessionStorage.setItem(BOOST_PENDING_STORAGE_KEY, String(now + BOOST_PENDING_WINDOW_MS));
  } catch {
    /* private mode — the success-page poll still covers the common case */
  }
}

export function clearBoostPending() {
  try {
    sessionStorage.removeItem(BOOST_PENDING_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function isBoostPending(now: number = Date.now()): boolean {
  try {
    const until = Number(sessionStorage.getItem(BOOST_PENDING_STORAGE_KEY) ?? 0);
    if (!until) return false;
    if (until <= now) {
      sessionStorage.removeItem(BOOST_PENDING_STORAGE_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Refresh every surface that shows the shopper's active boost. */
export function invalidateActiveBoostQueries(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: MY_ACTIVE_BOOST_KEY });
  void qc.invalidateQueries({ queryKey: STORE_ACTIVE_BOOST_KEY_PREFIX });
}

/**
 * Short-lived fast poll on the SAME shared boost query, used only while the
 * checkout success page shows a boost "activating" state. Polls every 5s until
 * an active boost appears or 2 minutes pass, then stops; the 5-minute
 * background interval of useMyActiveBoost is untouched.
 */
export function useBoostActivationPoll(active: boolean) {
  const fn = useServerFn(getMyActiveBoost);
  const { user } = useAuth();
  const [startedAt, setStartedAt] = useState<number | null>(null);
  useEffect(() => {
    if (active && startedAt === null) setStartedAt(Date.now());
  }, [active, startedAt]);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (startedAt === null) return;
    const remaining = startedAt + BOOST_ACTIVATION_WINDOW_MS - Date.now();
    if (remaining <= 0) { setTimedOut(true); return; }
    const timer = setTimeout(() => setTimedOut(true), remaining);
    return () => clearTimeout(timer);
  }, [startedAt]);
  const query = useQuery({
    queryKey: myActiveBoostQueryKey(user?.id),
    // A read failure stays an error. It is never coerced into "no boost" (021 T052 / PIP 09-08).
    queryFn: () => fn(),
    enabled: active && !!user,
    retry: false,
    staleTime: MY_ACTIVE_BOOST_POLL_MS,
    refetchInterval: (q) => {
      if (!active || timedOut || q.state.data) return false;
      if (startedAt !== null && Date.now() - startedAt >= BOOST_ACTIVATION_WINDOW_MS) return false;
      return BOOST_ACTIVATION_POLL_MS;
    },
    refetchIntervalInBackground: false,
  });
  return {
    boost: query.data ?? null,
    timedOut: timedOut && !query.data,
    failed: query.isError && !query.data,
  };
}

/**
 * Checkout-success boost sync. On a confirmed paid order, refresh every boost
 * surface at once (not after the 5-minute poll); when the order contains a
 * Power-Up, fast-poll until the grant appears and refresh the rail again then.
 */
export function usePaidOrderBoostSync({ orderId, paid, hasBoost, signedIn }: {
  orderId: string | null | undefined;
  paid: boolean;
  hasBoost: boolean;
  signedIn: boolean;
}): { state: "idle" | "activating" | "active" | "delayed" | "error"; multiplier: number | null } {
  const qc = useQueryClient();
  useEffect(() => {
    if (paid && orderId) invalidateActiveBoostQueries(qc);
  }, [paid, orderId, qc]);
  const activation = useBoostActivationPoll(signedIn && paid && hasBoost && !!orderId);
  const live = !!activation.boost;
  // Mark pending so other pages fast-poll too if the shopper navigates away
  // before the grant lands; cleared the moment it is live.
  useEffect(() => {
    if (signedIn && paid && hasBoost && orderId && !live) markBoostPending();
  }, [signedIn, paid, hasBoost, orderId, live]);
  useEffect(() => {
    if (live) {
      clearBoostPending();
      invalidateActiveBoostQueries(qc);
    }
  }, [live, qc]);
  if (!paid || !hasBoost) return { state: "idle", multiplier: null };
  return {
    state: activation.boost ? "active" : activation.failed ? "error" : activation.timedOut ? "delayed" : "activating",
    multiplier: activation.boost?.multiplier ?? null,
  };
}

/**
 * The ONE active-boost query, shared by BoostBanner and BoostDetailsCard
 * (both mount on /profile): same key + same options = one request.
 */
export function useMyActiveBoost() {
  const fn = useServerFn(getMyActiveBoost);
  const { user } = useAuth();
  const pendingOnMount = isBoostPending();
  // Signed out: the pending marker belongs to the previous account, so it goes (021 T052 / PIP 09-09).
  useEffect(() => {
    if (!user) clearBoostPending();
  }, [user]);
  return useQuery({
    queryKey: myActiveBoostQueryKey(user?.id),
    // No catch: a failed read is an error, not a confirmed "no boost". Only a real boost clears the pending marker.
    queryFn: async () => {
      const boost = await fn();
      if (boost) clearBoostPending();
      return boost;
    },
    enabled: !!user,
    retry: false,
    // Normal: one request per 5 min (the countdown runs locally). While a paid
    // boost is pending and not yet visible: poll every 5 s, bounded by the
    // 3-minute pending window.
    refetchInterval: (q) =>
      !q.state.data && isBoostPending() ? BOOST_ACTIVATION_POLL_MS : MY_ACTIVE_BOOST_POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: pendingOnMount ? 0 : MY_ACTIVE_BOOST_POLL_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

/**
 * Shown when the boost read failed and nothing is cached (021 T052 / PIP 09-08). It says the status is unknown and
 * offers a retry. It is not "no boost", and it never claims a boost is active.
 */
export function BoostUnavailable({ className = "", onRetry }: { className?: string; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      data-testid="boost-unavailable"
      className={`flex items-center gap-2 rounded-full border border-white/15 bg-black/30 px-3 py-1.5 text-xs text-white/70 ${className}`}
    >
      <Zap className="h-3.5 w-3.5 text-white/40" aria-hidden="true" />
      <span>{t("store.boost.unavailable")}</span>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 rounded-md px-2 underline underline-offset-2 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {t("store.boost.retry")}
      </button>
    </div>
  );
}

export function BoostBanner({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data, isError, refetch } = useMyActiveBoost();

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!data) return;
    const expiresAt = new Date(data.expiresAt).getTime();
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= expiresAt) {
        clearInterval(t);
        qc.invalidateQueries({ queryKey: MY_ACTIVE_BOOST_KEY });
      }
    }, 1000);
    return () => clearInterval(t);
  }, [data, qc]);

  // Re-sync the countdown clock immediately when the tab regains focus or
  // becomes visible so it never drifts after a background pause. The data
  // itself refreshes via refetchOnWindowFocus (stale-gated), not a forced
  // refetch on every focus event.
  useEffect(() => {
    const resync = () => setNow(Date.now());
    const onVis = () => {
      if (document.visibilityState === "visible") resync();
    };
    window.addEventListener("focus", resync);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", resync);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  if (!data) {
    // A failed read with nothing cached is shown as unavailable, never as silence that reads as "no boost".
    return isError ? <BoostUnavailable className={className} onRetry={() => void refetch()} /> : null;
  }
  const remaining = Math.max(0, new Date(data.expiresAt).getTime() - now);
  if (remaining <= 0) return null;

  const sourceLabel = data.source === "membership" ? t("store.boost.membership") : t("store.boost.store");

  return (
    <div
      className={`flex items-center gap-2 rounded-full border border-amber-400/40 bg-gradient-to-r from-amber-500/20 to-yellow-500/10 px-3 py-1.5 text-xs text-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.25)] ${className}`}
      aria-label={t("store.boost.bannerAria", { multiplier: data.multiplier, source: sourceLabel })}
    >
      <Zap className="h-3.5 w-3.5 text-amber-300" />
      <span className="font-display font-semibold tracking-widest">{t("store.boost.boosted", { multiplier: data.multiplier })}</span>
      <span className="text-amber-100/80">· {formatRemaining(remaining, t)}</span>
      <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-amber-200/90">
        {sourceLabel}
      </span>
    </div>
  );
}
