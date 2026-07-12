import { Bell, BellOff, Zap, Moon } from "lucide-react";
import { useEtaToastPrefs } from "@/lib/eta-toast-prefs";
import { cn } from "@/lib/utils";
import type { ToastFrequency } from "@/lib/eta-math";

const OPTIONS: { key: ToastFrequency; label: string; sub: string; Icon: typeof Bell }[] = [
  { key: "all", label: "All shifts", sub: "≥ 2d changes", Icon: Bell },
  { key: "major", label: "Major only", sub: "≥ 5d changes", Icon: Zap },
  { key: "off", label: "Off", sub: "no toasts", Icon: BellOff },
];

const HOURS = Array.from({ length: 24 }, (_, i) => i);

export function EtaToastSettings() {
  const { frequency, quietHoursEnabled, quietStart, quietEnd, set } = useEtaToastPrefs();

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <header className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-emerald-glow" />
        <h2 className="font-display text-sm font-bold text-pearl">ETA notifications</h2>
      </header>
      <p className="mt-1 text-[11px] text-mist">
        Control how often we ping you when your unlock ETA shifts.
      </p>

      <div
        className="mt-3 grid grid-cols-3 gap-2"
        role="radiogroup"
        aria-label="Notification frequency"
      >
        {OPTIONS.map((o) => {
          const active = frequency === o.key;
          const Icon = o.Icon;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ frequency: o.key })}
              className={cn(
                "rounded-2xl border px-3 py-2.5 text-left transition",
                active
                  ? "border-gold/60 bg-gold/15 text-pearl shadow-[0_0_18px_-6px_var(--gold)]"
                  : "border-border bg-onyx/30 text-mist hover:text-pearl",
              )}
            >
              <Icon className={cn("h-3.5 w-3.5", active ? "text-gold" : "text-mist")} />
              <p className="mt-1 text-[11px] font-bold">{o.label}</p>
              <p className="text-[10px] text-mist/70">{o.sub}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-2xl border border-border/70 bg-onyx/30 p-3">
        <label className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-[12px] font-semibold text-pearl">
            <Moon className="h-3.5 w-3.5 text-emerald-glow" />
            Quiet hours
          </span>
          <input
            type="checkbox"
            checked={quietHoursEnabled}
            onChange={(e) => set({ quietHoursEnabled: e.target.checked })}
            className="h-4 w-7 cursor-pointer appearance-none rounded-full bg-mist/30 transition before:ml-0.5 before:mt-0.5 before:block before:h-3 before:w-3 before:rounded-full before:bg-pearl before:transition checked:bg-emerald-glow checked:before:translate-x-3"
            aria-label="Enable quiet hours"
          />
        </label>
        {quietHoursEnabled && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <HourSelect label="From" value={quietStart} onChange={(v) => set({ quietStart: v })} />
            <HourSelect label="Until" value={quietEnd} onChange={(v) => set({ quietEnd: v })} />
          </div>
        )}
        <p className="mt-2 text-[10px] text-mist/60">
          During quiet hours, ETA toasts are silenced (your XP keeps tracking).
        </p>
      </div>
    </section>
  );
}

function HourSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-[0.2em] text-mist/70">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full rounded-lg border border-border bg-background/60 px-2 py-1.5 text-[12px] font-mono text-pearl"
      >
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {String(h).padStart(2, "0")}:00
          </option>
        ))}
      </select>
    </label>
  );
}
