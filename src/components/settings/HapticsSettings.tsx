import { useEffect, useState } from "react";
import { Sparkles, Trophy, Vibrate } from "lucide-react";
import { useHapticsPrefsStore } from "@/lib/haptics-prefs";
import {
  getHapticCapability,
  hapticBarakah,
  hapticSelection,
  milestoneHaptic,
  type HapticCapability,
} from "@/lib/haptics";
import { track } from "@/lib/analytics";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const CAPABILITY_LABEL: Record<HapticCapability, string> = {
  native: "Native Taptic Engine",
  vibrate: "Web Vibration API",
  "ios-switch": "iOS Safari Taptic Switch",
  visual: "Visual Tactile Pulse",
};

export function HapticsSettings() {
  const { t } = useI18n();
  const enabled = useHapticsPrefsStore((s) => s.enabled);
  const setEnabled = useHapticsPrefsStore((s) => s.setEnabled);
  const [capability, setCapability] = useState<HapticCapability>("visual");
  const [activePreset, setActivePreset] = useState<string | null>(null);

  useEffect(() => {
    setCapability(getHapticCapability());
  }, []);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    track("settings_haptics_toggled", { enabled: next });
    if (next) milestoneHaptic([15, 35, 22]);
  };

  const runPreview = (id: string, fn: () => void) => {
    fn();
    setActivePreset(id);
    window.setTimeout(() => setActivePreset((cur) => (cur === id ? null : cur)), 320);
  };

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Vibrate className="h-4 w-4 shrink-0 text-emerald-glow" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm font-bold text-pearl">{t("settings.haptics.title")}</h2>
              <span
                data-testid="haptic-capability-badge"
                className="rounded-full border border-border bg-onyx/40 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-gold"
              >
                {CAPABILITY_LABEL[capability]}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-mist">
              {t("settings.haptics.desc")}
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={t("settings.haptics.toggleAria")}
          onClick={toggle}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition",
            enabled ? "border-emerald-core bg-emerald-core" : "border-border bg-graphite/60",
          )}
        >
          <span
            className={cn(
              "inline-block h-4 w-4 transform rounded-full bg-white shadow transition",
              enabled ? "translate-x-5 rtl:-translate-x-5" : "translate-x-1 rtl:-translate-x-1",
            )}
          />
        </button>
      </header>

      <div className="mt-3 border-t border-border/70 pt-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist">
          Test haptic feel
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!enabled}
            onClick={() => runPreview("tap", hapticSelection)}
            className={cn(
              "min-h-10 cursor-pointer rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-45",
              activePreset === "tap"
                ? "border-emerald-glow bg-emerald-core/20 text-pearl"
                : "border-border bg-onyx/30 text-pearl hover:border-emerald-glow/50",
            )}
          >
            Tap
          </button>
          <button
            type="button"
            disabled={!enabled}
            onClick={() => runPreview("barakah", hapticBarakah)}
            className={cn(
              "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-45",
              activePreset === "barakah"
                ? "border-gold bg-gold/20 text-gold"
                : "border-border bg-onyx/30 text-pearl hover:border-gold/50",
            )}
          >
            <Sparkles className="h-3 w-3 text-gold" aria-hidden />
            Barakah
          </button>
          <button
            type="button"
            disabled={!enabled}
            onClick={() => runPreview("reward", () => milestoneHaptic())}
            className={cn(
              "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-45",
              activePreset === "reward"
                ? "border-emerald-glow bg-emerald-core/20 text-pearl"
                : "border-border bg-onyx/30 text-pearl hover:border-emerald-glow/50",
            )}
          >
            <Trophy className="h-3 w-3 text-emerald-glow" aria-hidden />
            Unlock
          </button>
        </div>
      </div>
    </section>
  );
}
