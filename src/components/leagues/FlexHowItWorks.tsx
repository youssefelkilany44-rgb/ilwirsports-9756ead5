/**
 * Spec 023 T19 / FR-018 — how a Flex match works, as a read-only stepper.
 * Static explainer: no data, no statuses. Each step describes a real action the app supports.
 */
import { cn } from "@/lib/utils";

// T20: move to i18n
const COPY = {
  label: "How a Flex match works",
  steps: [
    { title: "Propose", body: "Challenge a player in your division." },
    { title: "Accept", body: "The other player accepts or the match is voided." },
    { title: "Check in", body: "Both players scan the rotating QR at the venue." },
    { title: "Report", body: "One player reports the sets and the winner." },
    { title: "Confirm", body: "The other player confirms, or the result auto-confirms." },
  ],
};

type Props = { className?: string };

export function FlexHowItWorks({ className }: Props) {
  return (
    <section
      aria-label={COPY.label}
      className={cn("mx-4 mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4", className)}
    >
      <h2 className="mb-3 font-display text-sm font-bold text-pearl">{COPY.label}</h2>
      <ol className="flex flex-col gap-3">
        {COPY.steps.map((step, i) => (
          <li key={step.title} className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-7 shrink-0 place-items-center rounded-full border border-gold/50 bg-gold/10 text-[11px] font-bold text-gold"
            >
              {i + 1}
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-pearl">{step.title}</div>
              <p className="text-[12px] leading-snug text-muted-foreground">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
