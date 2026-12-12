/**
 * Spec036 A102 — controlled optional host setup for Football/Futsal.
 * Mounted only when staff policy permits hosting, OFF per new session.
 */
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import {
  initialSplitHalvesDraft,
  makeSplitHalvesFree,
  splitHalvesAllowedSport,
  splitHalvesConfigSchema,
  splitHalvesHasMixedPaymentClasses,
  withSplitHalvesCount,
  type SplitHalvesConfig,
} from "@/lib/sessions/split-halves";

type Props = {
  sportName: string | null;
  value: SplitHalvesConfig | null;
  onChange: (value: SplitHalvesConfig | null) => void;
  disabled?: boolean;
  priceLocked?: boolean;
};

export function SplitHalvesHostSetup({ sportName, value, onChange, disabled = false, priceLocked = false }: Props) {
  // F44: the price fields are plain numbers while you type and currency on blur.
  // A controlled input whose value is always "6.00" swallowed the second digit of
  // "10", so a host typing 10 got RM1.00. The draft text below is the field's own
  // state; the parsed cents still drive the config on every keystroke.
  const [priceDraft, setPriceDraft] = useState<Record<number, string>>({});
  if (!splitHalvesAllowedSport(sportName)) return null;
  const config = value ? splitHalvesConfigSchema.parse(value) : null;
  const enabled = config !== null;

  function changeCount(nextCount: number) {
    if (!config || nextCount < 2 || nextCount > 4) return;
    onChange(withSplitHalvesCount(config, nextCount as 2 | 3 | 4));
  }

  function changeTier(halves: number, priceCents: number | null) {
    if (!config || halves === config.halves_count && priceCents === null) return;
    const tiers = config.tiers.filter((item) => item.halves !== halves);
    if (priceCents !== null) tiers.push({ halves, price_cents: priceCents });
    onChange(splitHalvesConfigSchema.parse({ ...config, tiers }));
  }

  return (
    <section
      data-testid="split-halves-host-setup"
      className="space-y-4 rounded-2xl border border-emerald-500/35 bg-emerald-950/10 p-4"
      aria-label="Split-Halves optional new-session mode"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-semibold text-pearl">Split-Halves · Pay as You Play</h3>
          <p className="text-xs leading-relaxed text-mist">
            Optional for football and futsal. OFF by default: everyone uses the normal session fee.
            Turn ON to let players book 1 half, 2 halves or the full match — all free or at prices you set.
          </p>
        </div>
        <button
          type="button"
          disabled={disabled || priceLocked}
          role="switch"
          aria-checked={enabled}
          aria-label="Enable Split-Halves mode"
          onClick={() => onChange(enabled ? null : initialSplitHalvesDraft())}
          className={`min-h-11 min-w-16 shrink-0 rounded-full border px-3 text-xs font-bold disabled:opacity-50
            ${enabled ? "border-emerald-500 bg-emerald-600/25 text-emerald-300" : "border-border bg-card text-mist"}`}
        >
          {enabled ? "ON" : "OFF"}
        </button>
      </div>
      {config && (
        <>
          <div data-testid="split-halves-guidance" className="space-y-2 rounded-xl border border-border/70 bg-background/60 p-3 text-xs leading-relaxed">
            <p className="font-semibold text-pearl">How Pay as You Play works</p>
            <p className="text-mist"><span className="font-semibold text-pearl">1.</span> Choose 2, 3 or 4 playing segments. Set every offered package to RM0.00 for a free match, or set each to a paid price. Full match is required.</p>
            <p className="text-mist"><span className="font-semibold text-pearl">2.</span> Players pick a team spot and 1H / 2H / FULL. Free: no QR or receipt. Paid: each player sees their selected amount above the same reusable DuitNow QR, then uploads a receipt or chooses Pay at Venue.</p>
            <p className="text-mist"><span className="font-semibold text-pearl">3.</span> Your roster shows each player's package. For paid games, the Payments Console shows their expected amount for approval. You manage who plays H1, H2, H3 or H4.</p>
            <p className="text-mist">This mode does not shorten the session or assign specific half times automatically. Turning it OFF before players book returns to the normal fee; existing paid bookings cannot be silently repriced.</p>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-xl bg-background/45 p-3">
            <div>
              <p className="text-xs font-semibold text-pearl">Number of playing segments</p>
              <p className="text-[11px] text-mist">You can increase or decrease this before publishing.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Remove one playing segment"
                className="grid h-11 w-11 place-items-center rounded-xl border border-border disabled:opacity-40"
                disabled={disabled || priceLocked || config.halves_count <= 2}
                onClick={() => changeCount(config.halves_count - 1)}
              >
                <Minus className="h-4 w-4" />
              </button>
              <strong className="w-5 text-center text-lg tabular-nums text-pearl" aria-live="polite">
                {config.halves_count}
              </strong>
              <button
                type="button"
                aria-label="Add one playing segment"
                className="grid h-11 w-11 place-items-center rounded-xl border border-border disabled:opacity-40"
                disabled={disabled || priceLocked || config.halves_count >= 4}
                onClick={() => changeCount(config.halves_count + 1)}
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          <label className="block space-y-1 text-xs font-semibold text-pearl">
            Minutes per segment (optional information only)
            <input
              type="number"
              min={1}
              max={120}
              step={1}
              disabled={disabled}
              value={config.segment_minutes_note ?? ""}
              onChange={(event) => {
                const raw = event.target.value;
                const minutes = raw === "" ? null : Number(raw);
                if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 120)) return;
                onChange({ ...config, segment_minutes_note: minutes });
              }}
              className="premium-input w-full"
              placeholder="e.g. 25"
            />
          </label>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-pearl">Packages players can choose</p>
              <button
                type="button"
                disabled={disabled || priceLocked || config.tiers.every((tier) => tier.price_cents === 0)}
                onClick={() => onChange(makeSplitHalvesFree(config))}
                className="min-h-11 rounded-xl border border-emerald-core/50 bg-emerald-core/10 px-3 text-xs font-semibold text-emerald-glow disabled:cursor-default disabled:opacity-50"
                aria-label="Make all offered Split-Halves packages free"
              >
                Make all free
              </button>
            </div>
            {Array.from({ length: config.halves_count }, (_, index) => {
              const halves = index + 1;
              const isFull = halves === config.halves_count;
              const tier = config.tiers.find((t) => t.halves === halves);
              return (
                <div key={halves} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border border-border/60 p-3">
                  <label className="flex min-h-11 items-center gap-2 text-xs text-pearl">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-emerald-500"
                      checked={!!tier}
                      disabled={disabled || priceLocked || isFull}
                      aria-label={isFull ? "Full match is required" : `Offer ${halves} ${halves === 1 ? "half" : "halves"}`}
                      onChange={(e) => changeTier(halves, e.target.checked ? 0 : null)}
                    />
                    <span>{isFull ? "Full match" : `${halves} ${halves === 1 ? "half" : "halves"}`}</span>
                  </label>
                  {tier && (
                    <label className="flex min-w-0 items-center gap-2 text-xs text-mist">
                      <span>RM</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        disabled={disabled || priceLocked}
                        aria-label={`Price for ${isFull ? "full match" : `${halves} halves`}, MYR`}
                        className="premium-input min-w-0 w-full"
                        value={priceDraft[halves] ?? (tier.price_cents / 100).toFixed(2)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setPriceDraft((draft) => ({ ...draft, [halves]: raw }));
                          if (raw.trim() === "") return;
                          const n = Number(raw);
                          if (!Number.isFinite(n) || n < 0) return;
                          const cents = Math.round(n * 100);
                          if (cents > 100_000) return;
                          changeTier(halves, cents);
                        }}
                        onBlur={() => {
                          const raw = priceDraft[halves];
                          if (raw === undefined) return;
                          const n = Number(raw);
                          const cents = Number.isFinite(n) && n >= 0
                            ? Math.min(100_000, Math.round(n * 100))
                            : 0;
                          changeTier(halves, cents);
                          setPriceDraft((draft) => ({ ...draft, [halves]: (cents / 100).toFixed(2) }));
                        }}
                      />
                    </label>
                  )}
                </div>
              );
            })}
            {config.tiers.every((tier) => tier.price_cents === 0) && (
              <p data-testid="split-halves-free-booking" role="status" className="rounded-xl border border-emerald-core/40 bg-emerald-core/10 p-3 text-xs leading-relaxed text-pearl">
                Free match · all offered packages are RM0.00. Players can book their chosen halves without a QR, receipt or Pay at Venue payment.
              </p>
            )}
            {!splitHalvesHasMixedPaymentClasses(config) && config.tiers.some((tier) => tier.price_cents > 0) && (
              <p data-testid="split-halves-paid-booking" role="status" className="rounded-xl border border-border/70 bg-background/50 p-3 text-xs leading-relaxed text-mist">
                Paid match · upload one reusable static DuitNow QR in Community &amp; Access. Every player sees their own selected amount.
              </p>
            )}
            {splitHalvesHasMixedPaymentClasses(config) && (
              <p role="alert" className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
                Set every offered package to a paid price, or all to RM0.00 for a free game.
                Mixed free/paid packages cannot be published yet.
              </p>
            )}
            <p className="text-[11px] leading-relaxed text-mist">
              Each player books their chosen package, free or paid. Badges show 1H, 2H or FULL;
              you manage the actual half timing and bench rotations.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
