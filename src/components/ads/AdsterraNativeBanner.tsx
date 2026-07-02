/**
 * AdsterraNativeBanner — the /play Adsterra unit.
 *
 * Mount order (container-before-script, per Adsterra requirements):
 *   1) Clear any prior content (covers back/forward nav).
 *   2) Create the container <div id="<stored container id>"> and append to host.
 *   3) Create <script async data-cfasync="false" src="<stored script URL>">
 *      via document.createElement (never inline JSX) and append to host.
 *
 * A dataset-flag on the host guards against double-injection on re-render.
 * On unmount the host is cleared. While the vendor script hasn't loaded (or
 * a config value is missing / consent denied / ad-blocker detected) we show
 * the SAME premium placeholder card AdSlot.tsx uses for Google AdSense —
 * the placeholder disappears the moment the real script loads.
 *
 * Debug: shares the AdSlot debug surface (`?adDebug=1`, `window.__ilwirAdDebug`,
 * `localStorage["ilwir:adDebug"] === "1"`). Logs: saved URL, resolved container
 * id, script load / fail, blocker/consent state.
 */
import { useEffect, useRef, useState } from "react";
import { AdSlot } from "@/components/ads/AdSlot";

type Props = {
  scriptUrl: string | null;
  containerId: string | null;
  enabled: boolean;
  paddingX?: number;
};

type State = "idle" | "loading" | "loaded" | "error" | "blocked";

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
  // eslint-disable-next-line no-console
  console.log(`[Adsterra:${where}]`, payload);
}

export function AdsterraNativeBanner({
  scriptUrl,
  containerId,
  enabled,
  paddingX = 24,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<State>("idle");

  const configured = enabled && !!scriptUrl && !!containerId;

  useEffect(() => {
    if (!configured) {
      setState("idle");
      debugLog("skip", { reason: !enabled ? "disabled" : "missing-config", scriptUrl, containerId });
      return;
    }
    const host = hostRef.current;
    if (!host) return;

    const blocked =
      typeof window !== "undefined" &&
      !!(window as unknown as { __ilwirAdsBlocked?: boolean }).__ilwirAdsBlocked;
    if (blocked) {
      setState("blocked");
      debugLog("blocked", { scriptUrl, containerId });
      return;
    }

    // Clear any prior content on this host (back/forward nav re-mount path).
    host.innerHTML = "";
    delete host.dataset.injected;

    // 1) Container FIRST.
    const container = document.createElement("div");
    container.id = containerId!;
    container.style.width = "100%";
    host.appendChild(container);

    // Guard against re-injection racing in StrictMode.
    if (host.dataset.injected === "1") return;
    host.dataset.injected = "1";

    setState("loading");
    debugLog("inject", { scriptUrl, containerId });

    // 2) Script.
    const s = document.createElement("script");
    s.async = true;
    s.setAttribute("data-cfasync", "false");
    s.src = scriptUrl!;
    s.onload = () => {
      setState("loaded");
      debugLog("loaded", { scriptUrl, containerId });
    };
    s.onerror = (ev) => {
      setState("error");
      debugLog("error", { scriptUrl, containerId, ev: String(ev) });
    };
    host.appendChild(s);

    return () => {
      try {
        host.innerHTML = "";
        delete host.dataset.injected;
      } catch {
        /* no-op */
      }
    };
  }, [configured, scriptUrl, containerId, enabled]);

  const showPlaceholder = state !== "loaded";

  return (
    <div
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
      <div style={{ position: "relative", width: "100%", maxWidth: 480 }}>
        {/* Host stays mounted so the vendor script can find its container. */}
        <div
          ref={hostRef}
          data-testid="play-adsterra-slot"
          style={{
            width: "100%",
            minHeight: state === "loaded" ? 110 : 0,
            visibility: state === "loaded" ? "visible" : "hidden",
          }}
        />
        {showPlaceholder && (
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
      </div>
    </div>
  );
}

export default AdsterraNativeBanner;
