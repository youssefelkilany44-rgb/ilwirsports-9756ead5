/**
 * AdsterraNativeBanner — the /play Adsterra unit.
 *
 * Mount order (container-before-script, per Adsterra requirements):
 *   1) Clear any prior content (covers back/forward nav).
 *   2) Create the container <div id="<stored container id>"> and append to host.
 *   3) Create <script async data-cfasync="false" src="<stored script URL>">
 *      via document.createElement (never inline JSX) and append to host.
 *
 * On failure or timeout, a small on-page error card is shown with the last
 * error / timeout info and a Retry button that re-injects the script.
 *
 * Accessibility: the outer wrapper is a labelled region ("Sponsored advertisement"),
 * status updates ride on a polite live region so screen readers hear loading /
 * failure transitions.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AdSlot } from "@/components/ads/AdSlot";

type Props = {
  scriptUrl: string | null;
  containerId: string | null;
  enabled: boolean;
  paddingX?: number;
};

type State = "idle" | "loading" | "loaded" | "error" | "blocked" | "timeout";

const LOAD_TIMEOUT_MS = 8000;

function isAdDebug(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if ((window as unknown as { __ilwirAdDebug?: boolean }).__ilwirAdDebug === true) return true;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("adDebug") === "1") return true;
    return window.localStorage?.getItem("ilwir:adDebug") === "1";
  } catch {
    return false;
  }
}

function debugLog(where: string, payload: Record<string, unknown>) {
  if (!isAdDebug()) return;

  console.log(`[Adsterra:${where}]`, payload);
}

export function AdsterraNativeBanner({ scriptUrl, containerId, enabled, paddingX = 24 }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<State>("idle");
  const [lastError, setLastError] = useState<string>("");
  const [lastEventAt, setLastEventAt] = useState<string>("");
  const [retryTick, setRetryTick] = useState(0);

  const configured = enabled && !!scriptUrl && !!containerId;

  useEffect(() => {
    if (!configured) {
      setState("idle");
      debugLog("skip", {
        reason: !enabled ? "disabled" : "missing-config",
        scriptUrl,
        containerId,
      });
      return;
    }
    const host = hostRef.current;
    if (!host) return;

    const blocked =
      typeof window !== "undefined" &&
      !!(window as unknown as { __ilwirAdsBlocked?: boolean }).__ilwirAdsBlocked;
    if (blocked) {
      setState("blocked");
      setLastError("Ad blocker detected");
      setLastEventAt(new Date().toISOString());
      debugLog("blocked", { scriptUrl, containerId });
      return;
    }

    // Clear any prior content on this host (back/forward nav or retry re-mount).
    host.innerHTML = "";
    delete host.dataset.injected;

    // 1) Container FIRST.
    const container = document.createElement("div");
    container.id = containerId!;
    container.style.width = "100%";
    host.appendChild(container);

    if (host.dataset.injected === "1") return;
    host.dataset.injected = "1";

    setState("loading");
    setLastError("");
    setLastEventAt(new Date().toISOString());
    debugLog("inject", { scriptUrl, containerId, retry: retryTick });

    // 2) Script.
    const s = document.createElement("script");
    s.async = true;
    s.setAttribute("data-cfasync", "false");
    s.src = scriptUrl!;

    const timeoutId = window.setTimeout(() => {
      setState((prev) => {
        if (prev === "loading") {
          setLastError(`Script did not load within ${Math.round(LOAD_TIMEOUT_MS / 1000)}s`);
          setLastEventAt(new Date().toISOString());
          debugLog("timeout", { scriptUrl, containerId });
          return "timeout";
        }
        return prev;
      });
    }, LOAD_TIMEOUT_MS);

    s.onload = () => {
      window.clearTimeout(timeoutId);
      setState("loaded");
      setLastError("");
      setLastEventAt(new Date().toISOString());
      debugLog("loaded", { scriptUrl, containerId });
    };
    s.onerror = (ev) => {
      window.clearTimeout(timeoutId);
      setState("error");
      setLastError(`Script failed to load (${String(ev) || "network error"})`);
      setLastEventAt(new Date().toISOString());
      debugLog("error", { scriptUrl, containerId, ev: String(ev) });
    };
    host.appendChild(s);

    return () => {
      window.clearTimeout(timeoutId);
      try {
        host.innerHTML = "";
        delete host.dataset.injected;
      } catch {
        /* no-op */
      }
    };
  }, [configured, scriptUrl, containerId, enabled, retryTick]);

  const handleRetry = useCallback(() => {
    setRetryTick((n) => n + 1);
  }, []);

  const showPlaceholder = state !== "loaded";
  const isFailure = state === "error" || state === "timeout" || state === "blocked";

  // 021 FR-006 / AdSense policy — an unfilled, unconfigured or failed slot must
  // COLLAPSE for real visitors. A visible "slot unavailable" card is an empty ad
  // frame with an apology attached; only staff diagnostics may see it.
  if (!isAdDebug() && (!configured || isFailure || state === "idle")) {
    return null;
  }

  const statusMsg =
    state === "loaded"
      ? "Sponsored advertisement loaded."
      : state === "loading"
        ? "Loading sponsored advertisement…"
        : state === "timeout"
          ? "Sponsored advertisement timed out."
          : state === "error"
            ? "Sponsored advertisement failed to load."
            : state === "blocked"
              ? "Sponsored advertisement blocked."
              : "Sponsored advertisement placeholder shown.";

  return (
    <section
      role="region"
      aria-label="Sponsored advertisement"
      style={{
        paddingLeft: paddingX,
        paddingRight: paddingX,
        paddingTop: 20,
        paddingBottom: 20,
        width: "100%",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
      data-testid="play-adsterra-block"
      data-adsterra-state={state}
    >
      <div
        aria-hidden="true"
        style={{
          fontSize: 10,
          letterSpacing: "0.28em",
          textTransform: "uppercase",
          color: "rgba(255,255,255,0.5)",
          marginBottom: 8,
          fontWeight: 600,
        }}
      >
        Sponsored
      </div>

      {/* Polite live region — announces state transitions to assistive tech. */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="play-adsterra-status"
      >
        {statusMsg}
      </div>

      <div style={{ position: "relative", width: "100%", maxWidth: 480 }}>
        {/* Host stays mounted so the vendor script can find its container. */}
        <div
          ref={hostRef}
          data-testid="play-adsterra-slot"
          aria-label="Sponsored advertisement content"
          style={{
            width: "100%",
            minHeight: state === "loaded" ? 110 : 0,
            visibility: state === "loaded" ? "visible" : "hidden",
          }}
        />
        {showPlaceholder && !isFailure && (
          <div
            style={{
              position: state === "idle" ? "relative" : "absolute",
              inset: state === "idle" ? undefined : 0,
              width: "100%",
            }}
          >
            <AdSlot paddingX={0} />
          </div>
        )}
        {isFailure && (
          <div
            role="alert"
            data-testid="play-adsterra-error"
            data-adsterra-failure-kind={state}
            data-retry-count={retryTick}
            className="rounded-2xl border border-amber-400/30 bg-amber-500/[0.06] px-4 py-3 text-[12px] text-amber-100"
            style={{ width: "100%" }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="font-semibold uppercase tracking-wider text-[10px] text-amber-200/80">
                Sponsored slot unavailable
              </div>
              <button
                type="button"
                onClick={handleRetry}
                data-testid="play-adsterra-retry"
                aria-label="Retry loading sponsored advertisement"
                className="rounded-md border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-50 transition hover:bg-amber-500/20 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              >
                Retry
              </button>
            </div>
            <div className="mt-1.5 text-amber-100/90">
              {lastError || "The ad script could not be loaded."}
            </div>
            {/* Detailed diagnostics: failure kind, script URL, container id, retry count. */}
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 font-mono text-[10px] text-amber-200/70">
              <dt className="opacity-70">kind:</dt>
              <dd data-testid="play-adsterra-diag-kind">
                {state === "timeout"
                  ? `timeout (>${Math.round(LOAD_TIMEOUT_MS / 1000)}s)`
                  : state === "blocked"
                    ? "blocked (ad blocker / consent)"
                    : "script error"}
              </dd>
              <dt className="opacity-70">script_url:</dt>
              <dd className="break-all" data-testid="play-adsterra-diag-url">
                {scriptUrl || "—"}
              </dd>
              <dt className="opacity-70">container_id:</dt>
              <dd className="break-all" data-testid="play-adsterra-diag-cid">
                {containerId || "—"}
              </dd>
              <dt className="opacity-70">retries:</dt>
              <dd data-testid="play-adsterra-diag-retries">{retryTick}</dd>
              {lastEventAt && (
                <>
                  <dt className="opacity-70">last event:</dt>
                  <dd data-testid="play-adsterra-diag-last">{lastEventAt}</dd>
                </>
              )}
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}

export default AdsterraNativeBanner;
