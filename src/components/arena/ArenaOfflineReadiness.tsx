/**
 * ILWIR Arena — cold-offline readiness indicator.
 *
 * Small pill shown inside the arena header that explains what will and
 * won't load offline, based on service-worker + Cache Storage state.
 * Purely informational — never blocks the arena.
 *
 * Also handles registering the arena SW (via the guarded wrapper) so a
 * user visiting either arena route "primes" cold-offline readiness for
 * their next visit.
 */
import { useEffect, useState } from "react";
import { CloudOff, CloudCheck, CloudCog } from "lucide-react";
import { probeArenaOfflineReadiness, registerArenaSw } from "@/lib/arena-sw-register";

type State = "unknown" | "ready" | "priming" | "unsupported";

export function ArenaOfflineReadiness({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<State>("unknown");
  const [detail, setDetail] = useState<string>("Checking offline readiness…");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Fire-and-forget register — safe: refused in dev/preview/iframe.
      try {
        await registerArenaSw();
      } catch {
        /* noop */
      }
      const p = await probeArenaOfflineReadiness();
      if (cancelled) return;
      if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
        setState("unsupported");
        setDetail(
          "This browser can't cache the arena for cold-offline use. It will still run fully once open.",
        );
        return;
      }
      if (p.swActive && p.precached) {
        setState("ready");
        setDetail(
          "Arena is cached. It will open with no internet. Live sync to other devices still needs a connection.",
        );
      } else {
        setState("priming");
        setDetail(
          "Caching the arena for offline use. Come back once and it'll open without internet next time.",
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const label =
    state === "ready"
      ? "Offline-ready"
      : state === "priming"
        ? "Priming offline"
        : state === "unsupported"
          ? "Runtime-only"
          : "Checking…";

  const cls =
    state === "ready"
      ? "bg-emerald-500/15 text-emerald-200 ring-emerald-400/40"
      : state === "unsupported"
        ? "bg-white/10 text-white/70 ring-white/20"
        : "bg-sky-500/15 text-sky-200 ring-sky-400/40";

  const Icon = state === "ready" ? CloudCheck : state === "unsupported" ? CloudOff : CloudCog;

  return (
    <span
      role="status"
      aria-live="polite"
      title={detail}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] ring-1 ${cls}`}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {compact ? null : label}
    </span>
  );
}
