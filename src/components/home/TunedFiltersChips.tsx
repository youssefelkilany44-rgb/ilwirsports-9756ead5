import { Sparkles, Target, MapPin, Clock, Moon } from "lucide-react";
import type { MyPrefs, SportLite } from "@/lib/sport-prefs.functions";

const BAND_LABEL: Record<string, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
  late_night: "Late night",
};

export function TunedFiltersChips({
  prefs,
  sports,
  onTune,
}: {
  prefs: MyPrefs;
  sports: SportLite[];
  onTune: () => void;
}) {
  if (!prefs) return null;
  const sportNames = (prefs.favorite_sport_ids ?? [])
    .map((id) => sports.find((s) => s.id === id)?.name)
    .filter(Boolean) as string[];
  const bands = (prefs.preferred_time_bands ?? []).map((b) => BAND_LABEL[b] ?? b);

  const chips: { icon: any; label: string; tone: "emerald" | "gold" | "neutral" }[] = [];
  if (sportNames.length) {
    chips.push({
      icon: Sparkles,
      label: sportNames.slice(0, 3).join(" · ") + (sportNames.length > 3 ? ` +${sportNames.length - 3}` : ""),
      tone: "emerald",
    });
  }
  if (prefs.skill_level && prefs.skill_level !== "any") {
    chips.push({ icon: Target, label: prefs.skill_level, tone: "neutral" });
  }
  if (prefs.preferred_distance_km) {
    chips.push({ icon: MapPin, label: `${prefs.preferred_distance_km} km`, tone: "neutral" });
  }
  if (bands.length) {
    chips.push({ icon: Clock, label: bands.join(" · "), tone: "neutral" });
  }
  if (prefs.barakah_mode) {
    chips.push({ icon: Moon, label: "Barakah", tone: "gold" });
  }
  if (chips.length === 0) return null;

  return (
    <div className="mt-2 px-5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
        Your tuned filters
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {chips.map((c, i) => {
          const Icon = c.icon;
          const tone =
            c.tone === "emerald"
              ? "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow"
              : c.tone === "gold"
                ? "border-gold/40 bg-gold/10 text-gold"
                : "border-border bg-graphite/40 text-pearl";
          return (
            <span
              key={i}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize ${tone}`}
            >
              <Icon className="h-3 w-3" />
              {c.label}
            </span>
          );
        })}
        <button
          type="button"
          onClick={onTune}
          className="inline-flex items-center rounded-full border border-dashed border-mist/40 px-2.5 py-1 text-[11px] font-medium text-mist hover:border-emerald-core/40 hover:text-emerald-glow"
        >
          Edit
        </button>
      </div>
    </div>
  );
}
