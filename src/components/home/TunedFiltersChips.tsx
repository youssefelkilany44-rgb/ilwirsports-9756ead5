import { Target, MapPin, Clock, Moon, Pencil, Trash2 } from "lucide-react";
import type { MyPrefs, SportLite } from "@/lib/sport-prefs.functions";
import type { PrefsField } from "@/components/home/DiscoveryPrefsSheet";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

const BAND_KEYS: Record<string, string> = {
  morning: "home.prefs.band.morning",
  afternoon: "home.prefs.band.afternoon",
  evening: "home.prefs.band.evening",
  late_night: "home.prefs.band.lateNight",
};

export function TunedFiltersChips({
  prefs,
  sports,
  onTune,
  onEditField,
  onClear,
}: {
  prefs: MyPrefs;
  sports: SportLite[];
  onTune: () => void;
  /** Open the Tune sheet scrolled to a single field. */
  onEditField?: (field: PrefsField) => void;
  /** Open the Tune sheet pre-armed with the reset confirmation. */
  onClear?: () => void;
}) {
  const { t } = useI18n();
  if (!prefs) return null;
  const sportNames = (prefs.favorite_sport_ids ?? [])
    .map((id) => sports.find((s) => s.id === id)?.name)
    .filter(Boolean) as string[];
  const bands = (prefs.preferred_time_bands ?? []).map((b) => (BAND_KEYS[b] ? t(BAND_KEYS[b]) : b));

  type Chip = {
    icon: any;
    label: string;
    tone: "emerald" | "gold" | "neutral";
    field: PrefsField;
  };
  const chips: Chip[] = [];
  if (sportNames.length) {
    chips.push({
      icon: DiamondIcon,
      label:
        sportNames.length > 3
          ? t("home.prefs.sportsWithMore", {
              sports: sportNames.slice(0, 3).join(" · "),
              count: sportNames.length - 3,
            })
          : sportNames.slice(0, 3).join(" · "),
      tone: "emerald",
      field: "sports",
    });
  }
  if (prefs.skill_level && prefs.skill_level !== "any") {
    chips.push({
      icon: Target,
      label: t(`home.prefs.skill.${prefs.skill_level}`),
      tone: "neutral",
      field: "skill",
    });
  }
  if (prefs.preferred_distance_km) {
    chips.push({
      icon: MapPin,
      label: t("home.prefs.distance", { distance: prefs.preferred_distance_km }),
      tone: "neutral",
      field: "distance",
    });
  }
  if (bands.length) {
    chips.push({ icon: Clock, label: bands.join(" · "), tone: "neutral", field: "bands" });
  }
  if (prefs.barakah_mode) {
    chips.push({ icon: Moon, label: "Barakah", tone: "gold", field: "barakah" });
  }
  if (chips.length === 0) return null;

  // Short summary line — sport, time bands (used as date/time range), difficulty.
  const sportSummary = sportNames.length
    ? sportNames.length > 2
      ? t("home.prefs.sportsWithMore", {
          sports: sportNames.slice(0, 2).join(", "),
          count: sportNames.length - 2,
        })
      : sportNames.slice(0, 2).join(", ")
    : t("home.prefs.anySport");
  const timeSummary = bands.length ? bands.join(", ") : t("home.prefs.anyTime");
  const skillSummary =
    prefs.skill_level && prefs.skill_level !== "any"
      ? t(`home.prefs.skill.${prefs.skill_level}`)
      : t("home.prefs.anyLevel");

  return (
    <div id="tuned-filters-chips" className="mt-2 px-5 transition-shadow">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
          {t("home.prefs.tunedFilters")}
        </p>
        <button
          type="button"
          onClick={onTune}
          className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow hover:underline"
        >
          {t("home.prefs.tune")}
        </button>
      </div>
      <p className="mt-1 text-[11px] text-mist">
        <span className="capitalize text-pearl">{sportSummary}</span>
        <span className="mx-1.5 text-mist/60">·</span>
        <span className="capitalize text-pearl">{timeSummary}</span>
        <span className="mx-1.5 text-mist/60">·</span>
        <span className="capitalize text-pearl">{skillSummary}</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {chips.map((c) => {
          const Icon = c.icon;
          const tone =
            c.tone === "emerald"
              ? "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow"
              : c.tone === "gold"
                ? "border-gold/40 bg-gold/10 text-gold"
                : "border-border bg-graphite/40 text-pearl";
          return (
            <button
              key={c.field}
              type="button"
              onClick={() => (onEditField ? onEditField(c.field) : onTune())}
              aria-label={t("home.prefs.editFilter", {
                field: t(`home.prefs.field.${c.field}`),
              })}
              className={`group inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize transition-colors hover:brightness-110 ${tone}`}
            >
              <Icon className="h-3 w-3" />
              <span>{c.label}</span>
              <Pencil
                aria-hidden
                className="h-2.5 w-2.5 opacity-60 transition-opacity group-hover:opacity-100"
              />
            </button>
          );
        })}
        <button
          type="button"
          onClick={onTune}
          className="inline-flex items-center rounded-full border border-dashed border-mist/40 px-2.5 py-1 text-[11px] font-medium text-mist hover:border-emerald-core/40 hover:text-emerald-glow"
        >
          {t("home.prefs.editAll")}
        </button>
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            aria-label={t("home.prefs.clearAllAria")}
            className="inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-400/5 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:border-rose-400/60 hover:bg-rose-400/10"
          >
            <Trash2 className="h-3 w-3" />
            {t("home.prefs.clear")}
          </button>
        )}
      </div>
    </div>
  );
}
