/**
 * Spec 023 FR-007 item 3 — "How this session works". Four steps, dismissible. The dismissal is
 * remembered per viewer in localStorage (try/catch: storage can be blocked). Shown by default the
 * first time, so a new viewer always sees it once.
 */
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

const STORAGE_PREFIX = "ilwir:how-session-works:v1";

function storageKeyFor(viewerId: string | null): string {
  return `${STORAGE_PREFIX}:${viewerId ?? "anon"}`;
}

export function HowThisSessionWorks({ viewerId }: { viewerId: string | null }) {
  const storageKey = storageKeyFor(viewerId);
  const [dismissed, setDismissed] = useState(false);
  const { t } = useI18n();

  useEffect(() => {
    try {
      if (window.localStorage.getItem(storageKey) === "dismissed") setDismissed(true);
    } catch {
      // Storage unavailable: the guide simply stays visible.
    }
  }, [storageKey]);

  if (dismissed) return null;

  const steps = [
    {
      title: t("sessions.page.howItWorks.join.title"),
      body: t("sessions.page.howItWorks.join.body"),
    },
    {
      title: t("sessions.page.howItWorks.spot.title"),
      body: t("sessions.page.howItWorks.spot.body"),
    },
    {
      title: t("sessions.page.howItWorks.pay.title"),
      body: t("sessions.page.howItWorks.pay.body"),
    },
    {
      title: t("sessions.page.howItWorks.checkin.title"),
      body: t("sessions.page.howItWorks.checkin.body"),
    },
  ];

  const onDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(storageKey, "dismissed");
    } catch {
      // Not remembered on this device; still hidden for this visit.
    }
  };

  return (
    <section
      data-session-section="how-it-works"
      aria-labelledby="how-this-session-works-title"
      className="mt-6 rounded-3xl border border-border bg-card/60 p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          id="how-this-session-works-title"
          className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow"
        >
          {t("sessions.page.howItWorks.title")}
        </h2>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-11 shrink-0 rounded-full px-3 text-[11px] font-semibold text-mist underline-offset-4 hover:text-pearl hover:underline"
        >
          {t("sessions.page.howItWorks.dismiss")}
        </button>
      </div>
      <ol className="mt-4 space-y-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex items-start gap-3">
            <span
              aria-hidden
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-emerald-core/40 bg-emerald-core/10 text-[11px] font-bold text-emerald-glow"
            >
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-pearl">{step.title}</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-mist">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
