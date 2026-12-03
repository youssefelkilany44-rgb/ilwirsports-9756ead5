import { Eye, EyeOff, MonitorCog } from "lucide-react";
import { useMotionPrefsStore, type MotionMode } from "@/lib/motion-prefs";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const OPTIONS: {
  key: MotionMode;
  labelKey: "settings.motion.auto" | "settings.motion.reduce" | "settings.motion.full";
  subKey: "settings.motion.autoSub" | "settings.motion.reduceSub" | "settings.motion.fullSub";
  Icon: typeof Eye;
}[] = [
  { key: "auto", labelKey: "settings.motion.auto", subKey: "settings.motion.autoSub", Icon: MonitorCog },
  { key: "reduce", labelKey: "settings.motion.reduce", subKey: "settings.motion.reduceSub", Icon: EyeOff },
  { key: "full", labelKey: "settings.motion.full", subKey: "settings.motion.fullSub", Icon: Eye },
];

/**
 * Manual override for motion-heavy UI (atmosphere, celebrations, ETA toasts).
 * The pure resolver lives in `src/lib/motion-prefs.ts` and is unit-tested.
 */
export function MotionPreferenceSettings() {
  const { t } = useI18n();
  const mode = useMotionPrefsStore((s) => s.mode);
  const setMode = useMotionPrefsStore((s) => s.setMode);
  const { osPrefersReduced, reduced } = useMotionPreference();

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <header className="flex items-center gap-2">
        <Eye className="h-4 w-4 text-emerald-glow" />
        <h2 className="font-display text-sm font-bold text-pearl">{t("settings.motion.title")}</h2>
      </header>
      <p className="mt-1 text-[11px] text-mist">
        {t("settings.motion.desc")}
      </p>

      <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label={t("settings.motion.title")}>
        {OPTIONS.map((o) => {
          const active = mode === o.key;
          const Icon = o.Icon;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setMode(o.key)}
              className={cn(
                "rounded-2xl border px-3 py-2.5 text-start transition",
                active
                  ? "border-emerald-glow/60 bg-emerald-glow/15 text-pearl shadow-[0_0_18px_-6px_var(--emerald-glow)]"
                  : "border-border bg-onyx/30 text-mist hover:text-pearl",
              )}
            >
              <Icon className={cn("h-3.5 w-3.5", active ? "text-emerald-glow" : "text-mist")} />
              <p className="mt-1 text-[11px] font-bold">{t(o.labelKey)}</p>
              <p className="text-[10px] text-mist">{t(o.subKey)}</p>
            </button>
          );
        })}
      </div>

      <p className="mt-3 text-[10px] text-mist">
        {t("settings.motion.osSetting")}{" "}
        <span className="text-pearl/80">
          {osPrefersReduced ? t("settings.motion.reduce") : t("settings.motion.full")}
        </span>
        {" · "}
        {t("settings.motion.currentlyApplied")}{" "}
        <span className={cn("font-semibold", reduced ? "text-emerald-glow" : "text-pearl")}>
          {reduced ? t("settings.motion.reduced") : t("settings.motion.fullState")}
        </span>
      </p>
    </section>
  );
}
