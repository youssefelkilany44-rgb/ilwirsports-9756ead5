/**
 * Spec 023 T19 / FR-018 — how a Flex match works, as a read-only stepper.
 * Static explainer: no data, no statuses. Each step describes a real action the app supports.
 */
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

type Props = { className?: string };

export function FlexHowItWorks({ className }: Props) {
  const { t } = useI18n();
  const label = t("leagues.flex.how.label");
  const steps = [
    { title: t("leagues.flex.how.propose.title"), body: t("leagues.flex.how.propose.body") },
    { title: t("leagues.flex.how.accept.title"), body: t("leagues.flex.how.accept.body") },
    { title: t("leagues.flex.how.checkin.title"), body: t("leagues.flex.how.checkin.body") },
    { title: t("leagues.flex.how.report.title"), body: t("leagues.flex.how.report.body") },
    { title: t("leagues.flex.how.confirm.title"), body: t("leagues.flex.how.confirm.body") },
  ];
  return (
    <section
      aria-label={label}
      className={cn("mx-4 mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4", className)}
    >
      <h2 className="mb-3 font-display text-sm font-bold text-pearl">{label}</h2>
      <ol className="flex flex-col gap-3">
        {steps.map((step, i) => (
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
