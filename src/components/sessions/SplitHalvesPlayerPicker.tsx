import {
  splitHalvesPriceSummary,
  splitHalvesTierLabel,
  type SplitHalvesConfig,
} from "@/lib/sessions/split-halves";

export function SplitHalvesPlayerPicker({
  config,
  value,
  onChange,
  disabled = false,
}: {
  config: SplitHalvesConfig;
  value: number | null;
  onChange: (halves: number) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="space-y-2 rounded-2xl border border-emerald-core/35 bg-emerald-core/5 p-3"
      data-testid="split-halves-pick-your-spot">
      <legend className="px-1 text-xs font-semibold text-pearl">
        How many playing halves will you join?
      </legend>
      {config.segment_minutes_note && (
        <p className="text-[11px] text-mist">
          Approximately {config.segment_minutes_note} min per half.
        </p>
      )}
      <div className="grid gap-2" role="radiogroup" aria-label="Playing halves and payable amount">
        {[...config.tiers].sort((a,b) => a.halves - b.halves).map((tier) => {
          const label = splitHalvesTierLabel(tier.halves, config.halves_count);
          const checked = value === tier.halves;
          return (
            <button
              type="button"
              key={tier.halves}
              role="radio"
              aria-checked={checked}
              disabled={disabled}
              onClick={() => onChange(tier.halves)}
              className={`flex min-h-11 items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors disabled:opacity-40
                ${checked ? "border-emerald-core bg-emerald-core/15 text-pearl" : "border-border bg-card text-mist"}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                {label === "FULL" ? "Full match" : `${tier.halves} ${tier.halves===1?"half":"halves"}`}
                {checked && <span aria-hidden="true" className="text-emerald-glow">✓</span>}
              </span>
              <span className="text-sm font-bold tabular-nums text-emerald-glow">
                RM {(tier.price_cents / 100).toFixed(2)}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-mist">
        Your badge shows the package you select ({[...config.tiers]
          .sort((a, b) => a.halves - b.halves)
          .map((tier) => splitHalvesTierLabel(tier.halves, config.halves_count))
          .join(" / ")}). The host confirms the playing order, positions and substitutions.
      </p>
      <p className="sr-only">{splitHalvesPriceSummary(config)}</p>
    </fieldset>
  );
}
