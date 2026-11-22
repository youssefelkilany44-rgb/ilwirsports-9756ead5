/**
 * Quiet, visitor-initiated control on the Cookies page. Never a modal.
 * A publisher toggle is not visitor consent; absent choices fail closed.
 */
import { useEffect, useState } from "react";
import { getAdsConsent, setAdsConsent, type AdsConsent } from "./AdSenseLoader";

export function AdvertisingChoices() {
  const [choice, setChoice] = useState<AdsConsent>("denied");
  useEffect(() => {
    setChoice(getAdsConsent());
    const sync = () => setChoice(getAdsConsent());
    window.addEventListener("ilwir:ads-consent", sync);
    return () => window.removeEventListener("ilwir:ads-consent", sync);
  }, []);
  const update = (next: AdsConsent) => {
    setAdsConsent(next);
    setChoice(getAdsConsent());
  };
  return (
    <div id="advertising-choices" data-testid="quiet-advertising-choices"
      className="my-4 space-y-3 rounded-2xl border border-gold/25 bg-emerald-950/20 p-4 text-pearl">
      <h3 className="text-sm font-bold">Advertising preferences</h3>
      <p className="text-xs leading-6 text-mist">
        Optional third-party ads may use device information or cookies.
        Without permission, ILWIR does not load its optional Monetag, HilltopAds or Infolinks creative scripts.
        You may change your choice here at any time.
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Advertising permission">
        <button type="button" aria-pressed={choice === "denied"}
          onClick={() => update("denied")}
          className={"min-h-11 rounded-full border px-4 text-xs font-semibold " +
            (choice === "denied" ? "border-gold/70 bg-gold/15 text-gold" : "border-white/15 text-pearl")}>
          No third-party ads
        </button>
        <button type="button" aria-pressed={choice === "granted"}
          onClick={() => update("granted")}
          className={"min-h-11 rounded-full border px-4 text-xs font-semibold " +
            (choice === "granted" ? "border-emerald-400/70 bg-emerald-400/20 text-emerald-100" : "border-white/15 text-pearl")}>
          Allow optional ads
        </button>
      </div>
    </div>
  );
}
