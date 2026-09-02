/**
 * WizardShell — C6 row 4: ONE shell for both wizards (FR-110 eleven steps,
 * FR-117 eight steps). Rendering two bespoke wizard frames is the mistake
 * T120 names; every wizard is a step list plus this chrome.
 *
 * FR-111/FR-119b: the shell renders Back for every step after the first and
 * never unmounts step content on navigation — data loss lives in the shell,
 * so the guarantee cannot be per-wizard.
 */
import { ArrowLeft } from "lucide-react";

export type WizardStep<T> = {
  /** Step title, rendered in the shell header. */
  title: string;
  /** Renders the step's fields against the current draft data. */
  render: (ctx: {
    data: Partial<T>;
    update: (patch: Partial<T>) => void;
  }) => React.ReactNode;
  /** Returns an error string when the step cannot advance; null when it can. */
  validate?: (data: Partial<T>) => string | null;
};

export function WizardShell<T>({
  steps,
  step,
  data,
  update,
  onNext,
  onBack,
  onSubmit,
  submitting,
  labels,
}: {
  steps: WizardStep<T>[];
  step: number;
  data: Partial<T>;
  update: (patch: Partial<T>) => void;
  onNext: () => void;
  onBack: () => void;
  onSubmit: () => void;
  submitting: boolean;
  labels: { back: string; next: string; submit: string; stepOf: string };
}) {
  const safeStep = Number.isFinite(step) && step >= 0 ? Math.floor(step) : 0;
  const current = steps[safeStep];
  const error = current?.validate?.(data) ?? null;
  const isLast = safeStep === steps.length - 1;

  return (
    <div>
      {/* Step rail: one marker per step, current highlighted. Honest state,
          not decoration — the count IS the wizard's position. */}
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-mist">
        {labels.stepOf.replace("{n}", String(safeStep + 1)).replace("{total}", String(steps.length))}
      </p>
      <h2 className="mt-1 font-display text-xl font-bold text-pearl">{current?.title}</h2>
      {/* Render the step body as a COMPONENT, not by calling render() inline.
          Calling it as a plain function ran every hook inside a step in this
          component's own hook slots, so two steps with different hook counts
          produced a hook-order mismatch: React throws, unmounts the tree, and the
          page goes blank with the server HTML already painted. It also meant one
          step's useState was sharing a slot with another's. As a component each
          step gets its own instance, keyed by index so switching steps remounts
          cleanly and per-step state does not leak across. */}
      <div className="mt-5">
        {current ? <StepBody key={safeStep} step={current} data={data} update={update} /> : null}
      </div>

      {error ? (
        <p className="mt-3 text-xs text-gold" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mt-6 flex gap-2">
        {safeStep > 0 ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-5 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2.2} />
            {labels.back}
          </button>
        ) : null}
        <button
          type="button"
          onClick={isLast ? onSubmit : onNext}
          disabled={submitting || (!isLast && !!error)}
          className="min-h-11 flex-1 rounded-full bg-gradient-emerald text-[12px] font-bold uppercase tracking-[0.24em] text-primary-foreground shadow-emerald-soft disabled:opacity-50"
        >
          {isLast ? labels.submit : labels.next}
        </button>
      </div>
    </div>
  );
}

/**
 * Gives each wizard step its own component instance so its hooks live in its own
 * slots. The wizard's draft still lives in the parent via `data`/`update`, so the
 * FR-111/FR-119b guarantee holds — remounting the presentational body cannot lose
 * step content; it only clears step-local UI state such as an upload error, which
 * should not survive a step change anyway.
 */
function StepBody<T>({
  step,
  data,
  update,
}: {
  step: WizardStep<T>;
  data: Partial<T>;
  update: (patch: Partial<T>) => void;
}) {
  return <>{step.render({ data, update })}</>;
}
