import { Link } from "@tanstack/react-router";
import { Radar } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/** Primary discovery links shown in the homepage hero. */
export function HomeDiscoveryActions() {
  const { t } = useI18n();

  return (
    <div className="relative mt-4 flex flex-wrap items-center gap-2">
      <Link
        to="/sessions/map"
        aria-label={t("home.discoveryMap")}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-to-br from-emerald-core to-emerald-glow px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx transition hover:scale-[1.03] active:scale-[0.97]"
        style={{
          boxShadow:
            "0 8px 32px -8px oklch(0.45 0.16 160 / 0.55), inset 0 0 0 1px oklch(0.55 0.18 160 / 0.3)",
        }}
      >
        <Radar className="h-3.5 w-3.5 text-onyx" aria-hidden="true" />
        {t("home.discoveryMap")}
      </Link>
      <Link
        to="/discover"
        aria-label={`${t("home.discover.label")}: ${t("home.discover.aria")}`}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-gold/30 bg-gold/5 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-gold backdrop-blur-md transition hover:bg-gold/10 hover:border-gold/50 active:scale-[0.97]"
      >
        <Radar className="h-3.5 w-3.5" aria-hidden="true" />
        {t("home.discover.label")}
      </Link>
    </div>
  );
}
