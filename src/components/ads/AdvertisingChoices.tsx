/**
 * Consent remains explicit for pixels / interactive ad formats.
 * An eligible Malaysian inline Adcash Display can use a separate, transparent
 * opt-out policy. Never show an interruptive cookie dialog or manufacture
 * "granted" consent for a person who has not chosen it.
 */
import { useContext, useEffect, useState } from "react";
import { getStoredAdsChoice, setAdsConsent, type AdsConsent } from "./AdSenseLoader";
import { AdRegionContext } from "./AdRegionContext";
import { mayServeApprovedInlineDisplay } from "@/lib/publisher-display-policy";

export function AdvertisingChoices() {
  const edgeCountry = useContext(AdRegionContext);
  const [choice, setChoice] = useState<AdsConsent | null>(null);
  useEffect(() => {
    const sync = () => setChoice(getStoredAdsChoice());
    sync();
    window.addEventListener("ilwir:ads-consent", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("ilwir:ads-consent", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const update = (next: AdsConsent) => {
    setAdsConsent(next);
    setChoice(getStoredAdsChoice());
  };
  const automaticDisplay = choice === null && mayServeApprovedInlineDisplay(null, edgeCountry);
  return (
    <div id="advertising-choices" data-testid="quiet-advertising-choices"
      className="my-4 space-y-3 rounded-2xl border border-gold/25 bg-emerald-950/20 p-4 text-pearl">
      <h3 className="text-sm font-bold">Advertising preferences</h3>
      <p className="text-xs leading-6 text-mist">
        On Malaysian public pages, ILWIR may automatically show an inline Adcash display banner
        when enabled by the publisher. Adcash may use cookies or device information. This does
        not automatically approve tracking pixels, personalised Google ads, pop-ups or future networks.
        Outside Malaysia or when the region is unknown, optional ads wait for your permission.
      </p>
      <p className="text-xs font-semibold text-pearl" role="status" data-testid="advertising-preference-status">
        {choice === "denied"
          ? "Optional third-party ads disabled on this device."
          : choice === "granted"
            ? "You have allowed optional ads on this device."
            : automaticDisplay
              ? "Inline display ads may load automatically in Malaysia. You can turn them off below."
              : "Optional third-party ads are off until you choose to allow them."}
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
