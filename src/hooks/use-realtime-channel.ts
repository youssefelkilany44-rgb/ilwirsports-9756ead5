/**
 * useRealtimeChannel — reusable Supabase realtime subscription hook.
 *
 * - Generates a unique channel name per mount so React StrictMode's
 *   double-invoke can't reuse an already-subscribed channel (which causes
 *   "cannot add `postgres_changes` callbacks ... after `subscribe()`").
 * - Attaches all listeners BEFORE calling `.subscribe()` (Supabase requires
 *   this — listeners added after subscribe are rejected).
 * - Retries with exponential backoff on CHANNEL_ERROR / TIMED_OUT / CLOSED.
 * - Emits structured logs (console + analytics) including channelId, the
 *   logical key (e.g. session id), status, attempt and reason.
 * - Always tears the channel down on unmount so no stale listeners survive.
 */
import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import type {
  RealtimeChannel,
  RealtimePostgresChangesPayload,
  RealtimePostgresChangesFilter,
} from "@supabase/supabase-js";
import { track } from "@/lib/analytics";
import { nextBackoffMs } from "@/lib/capacity";

export type RealtimeStatus = "idle" | "joining" | "live" | "error";

type PgChangesEvent = "INSERT" | "UPDATE" | "DELETE" | "*";

export type PostgresListener = {
  event: PgChangesEvent;
  schema?: string;
  table: string;
  filter?: string;
  callback: (
    payload: RealtimePostgresChangesPayload<Record<string, unknown>>,
  ) => void;
};

export type UseRealtimeChannelOptions = {
  /** Stable logical key — used for log/analytics correlation (e.g. session id). */
  key: string;
  /** Short namespace for the channel name (e.g. "sp", "msg"). */
  namespace: string;
  /** postgres_changes listeners — added BEFORE subscribe(). */
  listeners: PostgresListener[];
  /** Disable subscription entirely (e.g. SSR or feature flag). */
  enabled?: boolean;
  /** Max retry attempts before giving up. Default: unlimited (caps via backoff). */
  maxAttempts?: number;
  /** Optional analytics event prefix. Default: "realtime". */
  analyticsPrefix?: string;
};

export type UseRealtimeChannelResult = {
  status: RealtimeStatus;
  error: string | null;
  attempt: number;
  /** When the next retry will fire (ms epoch), or null if not retrying. */
  nextRetryAt: number | null;
  /** Force a manual reconnect. */
  reconnect: () => void;
};

function logRealtime(
  level: "info" | "warn" | "error",
  message: string,
  ctx: Record<string, unknown>,
) {
  const payload = { scope: "realtime", message, ...ctx };
  // Structured single-line console log so it's grep-able in DevTools.
  if (level === "error") console.error("[realtime]", payload);
  else if (level === "warn") console.warn("[realtime]", payload);
  else console.info("[realtime]", payload);
}

export function useRealtimeChannel(
  opts: UseRealtimeChannelOptions,
): UseRealtimeChannelResult {
  const {
    key,
    namespace,
    listeners,
    enabled = true,
    maxAttempts,
    analyticsPrefix = "realtime",
  } = opts;

  const [status, setStatus] = React.useState<RealtimeStatus>("idle");
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const [nextRetryAt, setNextRetryAt] = React.useState<number | null>(null);
  const [nonce, setNonce] = React.useState(0);

  // Keep latest listeners in a ref so changing callback identity doesn't
  // tear down the channel on every render.
  const listenersRef = React.useRef(listeners);
  React.useEffect(() => {
    listenersRef.current = listeners;
  }, [listeners]);

  const reconnect = React.useCallback(() => {
    setAttempt(0);
    setError(null);
    setNextRetryAt(null);
    setNonce((n) => n + 1);
  }, []);

  // Subscription lifecycle.
  React.useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let cancelled = false;
    const channelId = `${namespace}:${key}:${nonce}:${Math.random()
      .toString(36)
      .slice(2, 10)}`;

    setStatus("joining");
    setError(null);
    logRealtime("info", "subscribing", { channelId, key, attempt });
    track(`${analyticsPrefix}.subscribe_start`, {
      channel_id: channelId,
      key,
      attempt,
    });

    let channel: RealtimeChannel = supabase.channel(channelId);

    // Attach ALL listeners BEFORE subscribe(). Wrap each callback so any
    // throw inside user code becomes a structured log instead of an
    // uncaught error in the realtime worker.
    for (const l of listenersRef.current) {
      const filter: RealtimePostgresChangesFilter<PgChangesEvent> = {
        event: l.event,
        schema: l.schema ?? "public",
        table: l.table,
        ...(l.filter ? { filter: l.filter } : {}),
      } as RealtimePostgresChangesFilter<PgChangesEvent>;

      channel = channel.on(
        // The supabase-js typing for this overload is awkward; the runtime
        // contract is "postgres_changes".
        "postgres_changes" as unknown as never,
        filter as never,
        ((payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
          try {
            l.callback(payload);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            logRealtime("error", "postgres_changes callback threw", {
              channelId,
              key,
              table: l.table,
              event: l.event,
              error: msg,
            });
            track(`${analyticsPrefix}.callback_error`, {
              channel_id: channelId,
              key,
              table: l.table,
              event: l.event,
              message: msg,
            });
          }
        }) as never,
      );
    }

    channel.subscribe((s, err) => {
      if (cancelled) return;
      if (s === "SUBSCRIBED") {
        setStatus("live");
        setError(null);
        setAttempt(0);
        setNextRetryAt(null);
        logRealtime("info", "subscribed", { channelId, key });
        track(`${analyticsPrefix}.subscribed`, { channel_id: channelId, key });
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
        const reason = err?.message ?? s;
        setStatus("error");
        setError(`Live updates disconnected (${s})`);
        logRealtime("warn", "subscribe failed", {
          channelId,
          key,
          status: s,
          reason,
          attempt,
        });
        track(`${analyticsPrefix}.subscribe_error`, {
          channel_id: channelId,
          key,
          status: s,
          reason,
          attempt,
        });
      }
    });

    return () => {
      cancelled = true;
      logRealtime("info", "unsubscribing", { channelId, key });
      // Best-effort cleanup — removeChannel is safe even if already closed.
      void supabase.removeChannel(channel).catch((e) => {
        logRealtime("warn", "removeChannel failed", {
          channelId,
          key,
          error: e instanceof Error ? e.message : String(e),
        });
      });
    };
    // We intentionally re-run only when key/nonce/enabled change. listeners
    // are read via ref so callback identity doesn't churn the subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, namespace, enabled, nonce]);

  // Exponential-backoff retry on error.
  React.useEffect(() => {
    if (status !== "error") return;
    if (typeof maxAttempts === "number" && attempt >= maxAttempts) {
      logRealtime("error", "max retry attempts reached", {
        key,
        attempt,
        maxAttempts,
      });
      return;
    }
    const delay = nextBackoffMs(attempt);
    const target = Date.now() + delay;
    setNextRetryAt(target);
    logRealtime("info", "retry scheduled", {
      key,
      attempt: attempt + 1,
      delay_ms: delay,
    });
    track(`${analyticsPrefix}.retry_scheduled`, {
      key,
      attempt: attempt + 1,
      delay_ms: delay,
    });
    const t = window.setTimeout(() => {
      setAttempt((n) => n + 1);
      setNonce((n) => n + 1);
    }, delay);
    return () => window.clearTimeout(t);
  }, [status, attempt, key, maxAttempts, analyticsPrefix]);

  return { status, error, attempt, nextRetryAt, reconnect };
}
