if (typeof window !== "undefined") (window as any).__safeRealtimeLoaded = true;
/**
 * safe-realtime — global hardening for every supabase.channel(...) call.
 *
 * Patches the underlying RealtimeClient so that `supabase.channel(name)`,
 * `.on(...)` and `.subscribe(...)` can NEVER synchronously throw into render.
 * If realtime is unavailable (WebSocket blocked, network drop, duplicate
 * topic, CHANNEL_ERROR / TIMED_OUT / CLOSED) callers transparently get a
 * no-op channel and the app keeps rendering via its normal queries.
 *
 * Behaviour change when realtime works = none. This wrapper only catches.
 *
 * Call once from `src/routes/__root.tsx` so all existing call sites
 * (chat, XP, participation, presence, sessions, notifications, etc.) inherit
 * the protection without per-file edits.
 */
import { supabase } from "./client";

let patched = false;

function makeNoopChannel(): any {
  const ch: any = {
    on: () => ch,
    subscribe: (cb?: (status: string) => void) => {
      try { cb?.("CHANNEL_ERROR"); } catch { /* ignore */ }
      return ch;
    },
    unsubscribe: () => Promise.resolve("ok"),
    send: () => Promise.resolve("ok"),
    track: () => Promise.resolve("ok"),
    untrack: () => Promise.resolve("ok"),
    topic: "noop",
    state: "closed",
  };
  return ch;
}

function wrapChannel(ch: any): any {
  if (!ch || ch.__safeWrapped) return ch;
  try {
    const origOn = typeof ch.on === "function" ? ch.on.bind(ch) : null;
    const origSubscribe = typeof ch.subscribe === "function" ? ch.subscribe.bind(ch) : null;

    if (origOn) {
      ch.on = (...args: any[]) => {
        try {
          const last = args[args.length - 1];
          if (typeof last === "function") {
            const userCb = last;
            args[args.length - 1] = (payload: any) => {
              try { return userCb(payload); } catch { /* swallow callback errors */ }
            };
          }
          return origOn(...args);
        } catch {
          return ch;
        }
      };
    }

    if (origSubscribe) {
      ch.subscribe = (cb?: (status: string, err?: Error) => void) => {
        const safeCb = cb
          ? (status: string, err?: Error) => { try { cb(status, err); } catch { /* swallow */ } }
          : undefined;
        try {
          return origSubscribe(safeCb);
        } catch {
          try { safeCb?.("CHANNEL_ERROR"); } catch { /* swallow */ }
          return ch;
        }
      };
    }

    Object.defineProperty(ch, "__safeWrapped", { value: true, enumerable: false });
  } catch {
    /* if wrapping fails, return original channel untouched */
  }
  return ch;
}

export function ensureSafeRealtime() {
  if (patched || typeof window === "undefined") return;
  try {
    const rt: any = (supabase as any).realtime;
    if (!rt || typeof rt.channel !== "function" || rt.__safePatched) {
      patched = true;
      return;
    }
    const origChannel = rt.channel.bind(rt);
    rt.channel = (name: string, opts?: any) => {
      try {
        const ch = origChannel(name, opts);
        return wrapChannel(ch);
      } catch {
        // Channel creation itself threw (e.g. duplicate topic, WS unavailable).
        return makeNoopChannel();
      }
    };
    Object.defineProperty(rt, "__safePatched", { value: true, enumerable: false });
    (window as any).__safeRealtimeApplied = true;
    patched = true;
  } catch {
    // Never break boot if the patch itself fails.
    patched = true;
  }
}

// Side-effect: patch on import so any subsequent supabase.channel(...) call
// — from any hook, anywhere in the app — is bulletproof. Idempotent.
if (typeof window !== "undefined") {
  try { ensureSafeRealtime(); } catch { /* never break boot */ }
}

