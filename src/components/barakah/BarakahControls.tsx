/**
 * BarakahControls — sessions-tab control panel.
 *
 * Lets the user audition intensity presets without committing them to the
 * global Barakah setting, switch render mode (GPU particles vs lighter CPU),
 * apply an extra accessibility motion-reduction beyond prefers-reduced-motion,
 * and fine-tune motion speed + neon glow strength.
 *
 * The panel is presentation only — it reads/writes the Barakah store and
 * lifts the ephemeral `previewIntensity` to the parent so the Sessions
 * scope can apply the override CSS variables.
 */
import { Sparkles, Zap, Cpu, Eye, EyeOff, Check } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetDescription,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { useApp, type BarakahIntensity } from "@/lib/store";
import { cn } from "@/lib/utils";

const TIERS: { value: BarakahIntensity; label: string; hint: string }[] = [
  { value: "subtle", label: "Subtle", hint: "Soft glow, minimal motion" },
  { value: "standard", label: "Standard", hint: "Balanced cinematic feel" },
  { value: "cinematic", label: "Cinematic", hint: "Maximum atmosphere" },
];

export function BarakahControls({
  previewIntensity,
  onPreviewChange,
}: {
  previewIntensity: BarakahIntensity | null;
  onPreviewChange: (v: BarakahIntensity | null) => void;
}) {
  const barakah = useApp((s) => s.barakah);
  const intensity = useApp((s) => s.barakahIntensity);
  const renderMode = useApp((s) => s.barakahRenderMode);
  const a11yReduce = useApp((s) => s.barakahA11yReduce);
  const speed = useApp((s) => s.barakahSpeed);
  const glow = useApp((s) => s.barakahGlow);
  const setIntensity = useApp((s) => s.setBarakahIntensity);
  const setRenderMode = useApp((s) => s.setBarakahRenderMode);
  const setA11yReduce = useApp((s) => s.setBarakahA11yReduce);
  const setSpeed = useApp((s) => s.setBarakahSpeed);
  const setGlow = useApp((s) => s.setBarakahGlow);

  if (!barakah) return null;
  const effective = previewIntensity ?? intensity;
  const isPreviewing = previewIntensity !== null && previewIntensity !== intensity;

  return (
    <Sheet onOpenChange={(open) => { if (!open) onPreviewChange(null); }}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label="Tune Barakah Mode"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--surface-glass)] text-emerald-glow backdrop-blur-xl hairline-soft transition active:scale-[0.94] hover:shadow-[0_0_22px_-6px_color-mix(in_oklab,var(--emerald-glow)_55%,transparent)]"
        >
          <Sparkles className="h-[18px] w-[18px]" />
        </button>
      </SheetTrigger>
      <SheetContent side="bottom" className="rounded-t-3xl">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-glow" />
            Tune Barakah Mode
          </SheetTitle>
          <SheetDescription>
            Sessions-only. Audition tiers, swap render mode, and fine-tune motion.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-6">
          {/* Intensity preview */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-pearl">Intensity preview</h3>
              {isPreviewing && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1 text-xs"
                  onClick={() => {
                    setIntensity(previewIntensity!);
                    onPreviewChange(null);
                  }}
                >
                  <Check className="h-3.5 w-3.5" /> Apply
                </Button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {TIERS.map((t) => {
                const active = effective === t.value;
                const isCommitted = intensity === t.value && !isPreviewing;
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() =>
                      onPreviewChange(t.value === intensity ? null : t.value)
                    }
                    className={cn(
                      "rounded-xl border px-3 py-2.5 text-left transition",
                      active
                        ? "border-emerald-glow/60 bg-emerald-glow/10 text-pearl shadow-[0_0_18px_-6px_color-mix(in_oklab,var(--emerald-glow)_55%,transparent)]"
                        : "border-white/10 bg-white/[0.03] text-mist hover:text-pearl",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide">
                        {t.label}
                      </span>
                      {isCommitted && (
                        <span className="rounded-full bg-emerald-glow/15 px-1.5 text-[9px] font-bold uppercase text-emerald-glow">
                          on
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-tight opacity-80">{t.hint}</p>
                  </button>
                );
              })}
            </div>
            {isPreviewing && (
              <p className="mt-2 text-[11px] text-emerald-glow/80">
                Previewing {previewIntensity}. Tap Apply to keep, or close to revert.
              </p>
            )}
          </section>

          {/* Render mode */}
          <section>
            <h3 className="mb-2 text-sm font-semibold text-pearl">Render mode</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRenderMode("gpu")}
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition",
                  renderMode === "gpu"
                    ? "border-emerald-glow/60 bg-emerald-glow/10 text-pearl"
                    : "border-white/10 bg-white/[0.03] text-mist",
                )}
              >
                <Zap className="h-4 w-4" />
                <div>
                  <div className="text-xs font-semibold">GPU particles</div>
                  <div className="text-[11px] opacity-70">Full atmosphere</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setRenderMode("cpu")}
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition",
                  renderMode === "cpu"
                    ? "border-emerald-glow/60 bg-emerald-glow/10 text-pearl"
                    : "border-white/10 bg-white/[0.03] text-mist",
                )}
              >
                <Cpu className="h-4 w-4" />
                <div>
                  <div className="text-xs font-semibold">Lighter CPU</div>
                  <div className="text-[11px] opacity-70">No particles, soft blur</div>
                </div>
              </button>
            </div>
          </section>

          {/* Accessibility reduce */}
          <section className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              {a11yReduce ? (
                <EyeOff className="h-4 w-4 text-mist" />
              ) : (
                <Eye className="h-4 w-4 text-mist" />
              )}
              <div>
                <div className="text-xs font-semibold text-pearl">Reduce motion (a11y)</div>
                <div className="text-[11px] text-mist">
                  Pauses sweep + particles even if your OS doesn't.
                </div>
              </div>
            </div>
            <Switch checked={a11yReduce} onCheckedChange={setA11yReduce} />
          </section>

          {/* Speed slider */}
          <section>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-sm font-semibold text-pearl">Motion speed</label>
              <span className="text-xs text-mist">{speed.toFixed(2)}×</span>
            </div>
            <Slider
              value={[speed]}
              min={0.5}
              max={2}
              step={0.05}
              onValueChange={([v]) => setSpeed(v)}
            />
            <div className="mt-1 flex justify-between text-[10px] uppercase tracking-wider text-mist/70">
              <span>Slow</span>
              <span>Fast</span>
            </div>
          </section>

          {/* Glow slider */}
          <section>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-sm font-semibold text-pearl">Neon glow</label>
              <span className="text-xs text-mist">{glow.toFixed(2)}×</span>
            </div>
            <Slider
              value={[glow]}
              min={0.5}
              max={2}
              step={0.05}
              onValueChange={([v]) => setGlow(v)}
            />
            <div className="mt-1 flex justify-between text-[10px] uppercase tracking-wider text-mist/70">
              <span>Faint</span>
              <span>Bold</span>
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
