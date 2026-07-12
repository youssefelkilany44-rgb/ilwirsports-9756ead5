/**
 * createSafeChannel — the ONE shared helper every realtime call site uses.
 *
 * Wraps `supabase.channel().on().subscribe()` in defensive try/catch so a
 * realtime failure (synchronous setup throw — "cannot add postgres_changes
 * callbacks after subscribe()" — OR async CHANNEL_ERROR / TIMED_OUT / CLOSED
 * / network drop) NEVER blanks the page. Callers keep rendering via their
 * normal queries.
 *
 * Behaviour when realtime works = unchanged. This helper only catches.
 *
 * Usage:
 *   useEffect(() => {
 *     const cleanup = createSafeChannel(
 *       `my-topic:${id}`,
 *       (ch) => ch.on("postgres_changes", { ... }, (p) => doStuff(p)),
 *       (status) => { if (status === "SUBSCRIBED") refetch(); },
 *     );
 *     return cleanup;
 *   }, [id]);
 *
 * Guarantees:
 *  - Unique topic per mount (random suffix appended) so React StrictMode's
 *    double-invoke can't collide on "cannot add callbacks after subscribe()".
 *  - All sync throws from channel() / .on() / .subscribe() are swallowed.
 *  - Status callback errors are swallowed.
 *  - removeChannel on cleanup is guarded — safe under StrictMode double-mount.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./client";

export type SafeChannelStatus = (status: string, err?: Error) => void;

export function createSafeChannel(
  baseTopic: string,
  configure: (ch: RealtimeChannel) => void,
  onStatus?: SafeChannelStatus,
  channelOpts?: Record<string, unknown>,
): () => void {
  // Unique per-call suffix — StrictMode double-invoke or two components on
  // the same logical topic can never collide.
  const suffix =
    (typeof globalThis !== "undefined" && globalThis.crypto?.randomUUID?.()) ||
    Math.random().toString(36).slice(2, 10);
  const topic = `${baseTopic}:${suffix}`;

  let ch: RealtimeChannel | null = null;
  try {
    ch = channelOpts
      ? (
          supabase as unknown as {
            channel: (t: string, o?: Record<string, unknown>) => RealtimeChannel;
          }
        ).channel(topic, channelOpts)
      : supabase.channel(topic);
  } catch {
    return () => {};
  }

  try {
    configure(ch);
  } catch {
    // Setup threw (e.g. ".on after subscribe()"). Tear down anything that
    // was registered and bail — caller keeps rendering via normal query.
    try {
      void Promise.resolve(supabase.removeChannel(ch)).catch(() => {});
    } catch {}
    return () => {};
  }

  try {
    ch.subscribe((status, err) => {
      try {
        onStatus?.(status, err);
      } catch {
        /* swallow callback throws */
      }
    });
  } catch {
    try {
      void Promise.resolve(supabase.removeChannel(ch)).catch(() => {});
    } catch {}
    return () => {};
  }

  return () => {
    const toRemove = ch;
    ch = null;
    if (!toRemove) return;
    try {
      void Promise.resolve(supabase.removeChannel(toRemove)).catch(() => {});
    } catch {
      /* ignore */
    }
  };
}

/**
 * safeSubscribe — minimal escape hatch for legacy call sites that build the
 * channel chain themselves (and need the channel reference for presence /
 * broadcast / .track()). Wraps `.subscribe(cb?)` so a sync setup throw
 * (e.g. WebSocket constructor failure) cannot reach React.
 *
 * Also returns a guarded teardown helper to mirror createSafeChannel's
 * cleanup safety.
 */
export function safeSubscribe(
  channel: RealtimeChannel | null | undefined,
  callback?: (status: string, err?: Error) => void,
): void {
  if (!channel) return;
  try {
    channel.subscribe((status, err) => {
      try {
        callback?.(status, err);
      } catch {
        /* swallow */
      }
    });
  } catch {
    try {
      void Promise.resolve(supabase.removeChannel(channel)).catch(() => {});
    } catch {
      /* ignore */
    }
  }
}

export function safeRemoveChannel(channel: RealtimeChannel | null | undefined): void {
  if (!channel) return;
  try {
    void Promise.resolve(supabase.removeChannel(channel)).catch(() => {});
  } catch {
    /* ignore */
  }
}
