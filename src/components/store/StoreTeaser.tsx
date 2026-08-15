import { Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/**
 * Shown on the unfiltered storefront when the live catalogue has at most one
 * purchasable product, so a near-empty store still reads as intentional rather
 * than broken. Copy is deliberately neutral — it never promises a specific,
 * unapproved future drop.
 */
export function StoreTeaser() {
  const { t } = useI18n();
  return (
    <div className="mx-5 mt-4 overflow-hidden rounded-2xl border border-emerald-900/40 bg-gradient-to-br from-onyx via-card to-onyx p-5 text-center shadow-depth-1">
      <div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-400/30">
        <Sparkles className="h-5 w-5 text-emerald-300" />
      </div>
      <p className="mt-3 font-display text-base font-bold text-pearl">{t("store.teaser.title")}</p>
      <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-mist">
        {t("store.teaser.body")}
      </p>
    </div>
  );
}
