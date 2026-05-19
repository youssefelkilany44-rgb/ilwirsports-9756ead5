/**
 * RegionSettings
 *
 * Smart locale region selector. Strictly for localization (currency display,
 * date/number formatting, language suggestions). Decoupled from GPS-based
 * discovery — we never read geolocation here.
 *
 * Inference cascade (fastest → most precise):
 *   1. Sync: navigator.language country suffix + Intl timezone → region
 *   2. Async: Cloudflare edge trace (loc=XX) — best-effort, no key
 */
import { useEffect, useMemo, useState } from "react";
import { MapPin, Sparkles, Wand2 } from "lucide-react";
import {
  REGION_META,
  REGIONS,
  inferRegionFromIp,
  inferRegionSync,
  useRegionStore,
  type Region,
} from "@/lib/region";
import { useI18n } from "@/lib/i18n";
import { track } from "@/lib/analytics";

export function RegionSettings() {
  const { t } = useI18n();
  const region = useRegionStore((s) => s.region);
  const source = useRegionStore((s) => s.source);
  const setRegion = useRegionStore((s) => s.setRegion);
  const [suggested, setSuggested] = useState<Region | null>(null);
  const [refining, setRefining] = useState(false);

  // Sync inference once on mount.
  useEffect(() => {
    const inf = inferRegionSync();
    if (inf && inf !== region) setSuggested(inf);
  }, [region]);

  async function refineFromIp() {
    setRefining(true);
    const ipRegion = await inferRegionFromIp();
    setRefining(false);
    if (!ipRegion) return;
    setSuggested(ipRegion);
    track("settings.region_inferred", { source: "ip", region: ipRegion });
  }

  function applySuggested() {
    if (!suggested) return;
    track("settings.region_changed", {
      from: region,
      to: suggested,
      source: "auto",
    });
    setRegion(suggested, "auto");
    setSuggested(null);
  }

  function handleSelect(next: Region) {
    if (next === region) return;
    track("settings.region_changed", {
      from: region,
      to: next,
      source: "manual",
    });
    setRegion(next, "manual");
  }

  const ordered = useMemo<Region[]>(() => {
    if (!suggested) return [...REGIONS];
    return [suggested, ...REGIONS.filter((r) => r !== suggested)];
  }, [suggested]);

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <header className="flex items-center gap-2">
        <MapPin className="h-4 w-4 text-emerald-glow" />
        <h2 className="font-display text-sm font-bold text-pearl">
          {t("settings.row.region")}
        </h2>
      </header>
      <p className="mt-2 text-[11px] text-mist">{t("region.helper")}</p>

      {suggested && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gold/30 bg-gold/5 px-3 py-2 text-[11px] text-gold">
          <span className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5" />
            {t("region.suggested")}: {REGION_META[suggested].flag}{" "}
            {REGION_META[suggested].native}
          </span>
          <button
            type="button"
            onClick={applySuggested}
            className="rounded-full bg-gold/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold hover:bg-gold/25"
          >
            {t("region.applySuggested")}
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={refineFromIp}
        disabled={refining}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card/40 px-4 py-2.5 text-[11px] uppercase tracking-[0.2em] text-mist hover:text-pearl disabled:opacity-60"
      >
        <Wand2 className="h-3.5 w-3.5" />
        {refining ? t("region.refining") : t("region.refineFromIp")}
      </button>

      {region && (
        <p className="mt-3 text-[10px] uppercase tracking-[0.25em] text-mist">
          {t("region.current")}: {REGION_META[region].flag}{" "}
          {REGION_META[region].native} ·{" "}
          {source === "auto" ? t("region.auto") : t("region.manual")}
        </p>
      )}

      <ul className="mt-4 grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto pr-1">
        {ordered.map((r) => {
          const meta = REGION_META[r];
          const active = region === r;
          return (
            <li key={r}>
              <button
                type="button"
                onClick={() => handleSelect(r)}
                className={[
                  "flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition",
                  active
                    ? "border-emerald-core/50 bg-emerald-core/10"
                    : "border-border bg-card/40 hover:border-emerald-core/30",
                ].join(" ")}
              >
                <span className="flex items-center gap-3">
                  <span className="text-lg leading-none">{meta.flag}</span>
                  <span>
                    <span className="block text-sm font-medium text-pearl">
                      {meta.native}
                    </span>
                    <span className="block text-[10px] uppercase tracking-[0.2em] text-mist">
                      {meta.name} · {meta.currency}
                    </span>
                  </span>
                </span>
                {active && (
                  <span className="rounded-full bg-emerald-glow/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                    ✓
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
