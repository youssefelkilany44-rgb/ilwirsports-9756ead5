import { Vibrate } from "lucide-react";
import { useHapticsPrefsStore } from "@/lib/haptics-prefs";
import { milestoneHaptic } from "@/lib/haptics";
import { track } from "@/lib/analytics";

export function HapticsSettings() {
  const enabled = useHapticsPrefsStore((s) => s.enabled);
  const setEnabled = useHapticsPrefsStore((s) => s.setEnabled);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    track("settings_haptics_toggled", { enabled: next });
    if (next) milestoneHaptic([10, 30, 14]);
  };

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Vibrate className="h-4 w-4 text-emerald-glow" />
          <div>
            <h2 className="font-display text-sm font-bold text-pearl">
              Reward haptics
            </h2>
            <p className="mt-0.5 text-[11px] text-mist">
              Subtle vibrations for unlocks, XP gains, streak hits & coupon copies.
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Toggle reward haptics"
          onClick={toggle}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
            enabled ? "bg-emerald-core" : "bg-border"
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-pearl shadow transition ${
              enabled ? "translate-x-5" : "translate-x-0.5"
            }`}
          />
        </button>
      </header>
    </section>
  );
}
