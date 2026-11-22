/**
 * Spec036 R252 — QA-only display test of owner-approved HilltopAds zone
 * #7648581 (firstbox, MultiTag Banner). Official docs say this also
 * serves POPUPs by default. Never load in top-level document.
 * The public provider selection alone NEVER runs this script.
 *
 * QA mode requires /play?hilltop_test=1, explicit user click, and
 * existing advertising consent. The frame does not allow popups,
 * top-page navigation, forms, same-origin, or downloads.
 */
import { useEffect, useState } from "react";
import { getAdsConsent, setAdsConsent } from "./AdSenseLoader";

export const HILLTOP_ZONE_ID = "7648581";
export const HILLTOP_ZONE_NAME = "firstbox";
export const HILLTOP_ZONE_URL =
  "https://massivesalad.com/bmX.VcsOdiGilZ0/YeWCcV/-e/ma9luxZDUElSk/PUTCc/2NN/DZgD1ROgDIEytSNozuY-0/OMDnUj4zNSQZ";

/** Exact owner-supplied dynamic loader, isolated in a sandbox document. */
export const HILLTOP_SANDBOX_DOCUMENT = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1"></head>',
  '<body style="margin:0;padding:0;max-width:300px;min-height:250px;overflow:hidden">',
  '<script>(function(aot){',
  'var d=document,s=d.createElement("script"),l=d.currentScript||d.scripts[d.scripts.length-1];',
  's.settings=aot||{};',
  's.src="https://massivesalad.com/bmX.VcsOdiGilZ0/YeWCcV/-e/ma9luxZDUElSk/PUTCc/2NN/DZgD1ROgDIEytSNozuY-0/OMDnUj4zNSQZ";',
  's.async=true;',
  's.referrerPolicy="no-referrer-when-downgrade";',
  'l.parentNode.insertBefore(s,l);',
  '})({});</script></body></html>',
].join("");

export function HilltopAdsSandboxPreview({
  enabled,
  paddingX = 24,
}: {
  enabled: boolean;
  paddingX?: number;
}) {
  const [qaRequested, setQaRequested] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [requiresConsent, setRequiresConsent] = useState(false);

  // Defer browser-only URL check to effect for SSR hydration parity.
  useEffect(() => {
    try {
      setQaRequested(
        window.location.pathname === "/play" &&
        new URLSearchParams(window.location.search).get("hilltop_test") === "1",
      );
    } catch {
      setQaRequested(false);
    }
  }, []);

  if (!enabled || !qaRequested) return null;

  function startPreview() {
    if (getAdsConsent() !== "granted") {
      setRequiresConsent(true);
      return;
    }
    setRequiresConsent(false);
    setLoaded(true);
  }

  return (
    <div
      className="flex w-full flex-col items-center gap-2"
      style={{ boxSizing: "border-box", padding: "8px " + paddingX + "px" }}
      data-testid="hilltopads-qa-sandbox"
      data-hilltop-zone={HILLTOP_ZONE_ID}
      data-ad-provider="hilltopads"
      aria-label="HilltopAds isolated banner preview"
    >
      <p className="text-center text-xs text-muted-foreground">
        HilltopAds zone {HILLTOP_ZONE_ID} — isolated QA test, not production ad serving
      </p>
      {loaded ? (
        <iframe
          title="HilltopAds zone 7648581 isolated preview"
          data-testid="hilltopads-qa-frame"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          loading="eager"
          srcDoc={HILLTOP_SANDBOX_DOCUMENT}
          width={300}
          height={250}
          className="block w-full max-w-[300px] rounded-lg border border-border"
        />
      ) : (
        <button
          type="button"
          data-testid="hilltopads-qa-load"
          onClick={startPreview}
          className="min-h-11 rounded-lg border border-emerald-400/40 bg-emerald-900/40 px-4 text-sm font-semibold text-foreground"
        >
          Load isolated HilltopAds test banner
        </button>
      )}
      {requiresConsent ? (
        <div role="group" aria-label="Ad test privacy choice" className="flex max-w-sm flex-col items-center gap-2 text-center">
          <p role="alert" className="text-xs text-amber-300">
            This third-party advertising test can load external scripts and use
            device information or cookies. Choose whether to allow it on this browser.
          </p>
          <button
            type="button"
            data-testid="hilltopads-qa-consent"
            onClick={() => {
              setAdsConsent("granted");
              if (getAdsConsent() === "granted") {
                setRequiresConsent(false);
                setLoaded(true);
              }
            }}
            className="min-h-11 rounded-lg border border-emerald-400/40 bg-emerald-900/40 px-4 text-sm font-semibold text-foreground"
          >
            Allow third-party ads and load this test
          </button>
          <a href="/settings/ads-debug" className="text-xs underline text-muted-foreground">
            Manage or withdraw advertising consent
          </a>
        </div>
      ) : null}
      <p className="max-w-sm text-center text-[11px] text-muted-foreground">
        Popup permissions and top-page navigation are blocked. A network request
        does not prove banner fill. For normal ad serving, HilltopAds must disable
        the popup component of its MultiTag.
      </p>
    </div>
  );
}
