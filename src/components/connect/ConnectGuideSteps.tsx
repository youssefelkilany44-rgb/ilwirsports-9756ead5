/**
 * 026 T039 — the one renderer both connect surfaces use.
 *
 * `/connect` and `/ask-ilwir/connect` look different on purpose (one is a
 * public marketing page, one is an in-app setup panel), but they must not
 * *say* different things. Both render this component, which iterates the
 * shared `CONNECT_STEPS` in order and marks the plan-dependent step.
 *
 * `data-step-id` on each row is what the parity test reads.
 */
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Info } from "lucide-react";
import {
  PLAN_DISCLAIMER,
  type ConnectGuide,
  type ConnectPlatform,
} from "@/lib/ask-ilwir/connect-guide";

export function ConnectGuideSteps({
  guide,
  className,
  onStepAction,
}: {
  guide: ConnectGuide;
  className?: string;
  /** Optional per-step control (the in-app surface logs a "mark done"). */
  onStepAction?: (platform: ConnectPlatform, stepId: string) => void;
}) {
  return (
    <div className={className}>
      {guide.fallback ? (
        <p
          data-testid="connect-manual-fallback"
          className="mb-3 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/[0.08] px-3 py-2 text-[11px] text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          <span>{guide.fallback}</span>
        </p>
      ) : null}

      <ol className="space-y-2 text-sm text-mist">
        {guide.steps.map((step, i) => (
          <li key={step.id} data-step-id={step.id} className="flex items-start gap-3">
            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-emerald-400/30 bg-emerald-400/10 text-[11px] font-bold text-emerald-200">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1">
              {step.label}
              {step.planDependent ? (
                <span className="ml-1.5 rounded-full border border-amber-400/30 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-200">
                  plan dependent
                </span>
              ) : null}
            </span>
            {onStepAction && step.id === "approve" ? (
              <button
                type="button"
                onClick={() => onStepAction(guide.platform, step.id)}
                className="shrink-0 text-[10px] uppercase tracking-wide text-emerald-300/70 hover:text-amber-300"
              >
                Mark done
              </button>
            ) : null}
          </li>
        ))}
      </ol>

      {guide.planDependent ? (
        <p className="mt-3 flex items-start gap-2 text-[11px] text-mist/80">
          <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          <span>{PLAN_DISCLAIMER}</span>
        </p>
      ) : null}

      <p className="mt-3 text-[11px] text-mist/80">
        You can revoke access at any time from{" "}
        <Link to={guide.revokePath} className="text-emerald-300 underline">
          Settings → Connections
        </Link>
        .
      </p>
    </div>
  );
}
