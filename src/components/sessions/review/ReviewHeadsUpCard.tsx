/**
 * Spec 023 RN-1b: the heads-up shown before a session ends. The host learns that a review link arrives after the
 * session, and to share it with the WhatsApp group. A player learns they can review, and that reviewing counts
 * them as played and earns XP. The copy states no XP figure. The card is calm and compact, and the dismissal is
 * remembered per audience and session start. Not wired into any route yet.
 */
import { useEffect, useId, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  capsLabel,
  formatReviewNudgeWhen,
  readReviewNudgeDismissed,
  reviewNudgeStorageKey,
  writeReviewNudgeDismissed,
} from "@/components/sessions/review/review-nudge-utils";

export type ReviewHeadsUpAudience = "host" | "player";

export type ReviewHeadsUpCardProps = {
  audience: ReviewHeadsUpAudience;
  /** ISO instant the session starts. Shown as "Starts ..." only when it is a valid date. */
  startsAt: string | null;
  /** ISO instant reviews open. Shown as "Reviews open ..." only when it is a valid date. */
  reviewsOpenAt: string | null;
  className?: string;
};

export function ReviewHeadsUpCard({
  audience,
  startsAt,
  reviewsOpenAt,
  className,
}: ReviewHeadsUpCardProps) {
  const { t, locale, dir } = useI18n();
  const titleId = useId();
  const storageKey = reviewNudgeStorageKey(audience, startsAt);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setDismissed(readReviewNudgeDismissed(storageKey));
  }, [storageKey]);

  if (dismissed) return null;

  const rtl = dir === "rtl";
  const isHost = audience === "host";
  const title = isHost
    ? t("sessions.reviewNudge.host.title")
    : t("sessions.reviewNudge.player.title");
  const steps = isHost
    ? [
        t("sessions.reviewNudge.host.step1"),
        t("sessions.reviewNudge.host.step2"),
        t("sessions.reviewNudge.host.step3"),
      ]
    : [t("sessions.reviewNudge.player.step1"), t("sessions.reviewNudge.earnsXp")];
  const startsWhen = formatReviewNudgeWhen(startsAt, locale);
  const opensWhen = formatReviewNudgeWhen(reviewsOpenAt, locale);

  const onGotIt = () => {
    writeReviewNudgeDismissed(storageKey);
    setDismissed(true);
  };

  return (
    <section
      aria-labelledby={titleId}
      data-review-nudge="heads-up"
      data-audience={audience}
      className={cn("rounded-3xl border border-border bg-card/60 p-5", className)}
    >
      <p
        className={cn(
          "text-[10px] font-bold text-emerald-glow",
          capsLabel(rtl, "tracking-[0.3em]"),
        )}
      >
        {t("sessions.reviewNudge.heads.eyebrow")}
      </p>
      <h2 id={titleId} className="mt-1 text-[15px] font-semibold leading-snug text-pearl">
        {title}
      </h2>

      <ol className="mt-4 space-y-3">
        {steps.map((step, index) => (
          <li key={step} className="flex items-start gap-3">
            <span
              aria-hidden
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-emerald-core/40 bg-emerald-core/10 text-[11px] font-bold text-emerald-glow"
            >
              {index + 1}
            </span>
            <p className="min-w-0 text-[13px] leading-relaxed text-mist">{step}</p>
          </li>
        ))}
      </ol>

      {startsWhen || opensWhen ? (
        <div className="mt-4 space-y-1 text-[12px] text-mist">
          {startsWhen ? (
            <p>
              <time dateTime={startsAt ?? undefined}>
                {t("sessions.reviewNudge.starts", { when: startsWhen })}
              </time>
            </p>
          ) : null}
          {opensWhen ? (
            <p>
              <time dateTime={reviewsOpenAt ?? undefined}>
                {t("sessions.reviewNudge.opens", { when: opensWhen })}
              </time>
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={onGotIt}
          className={cn(
            "inline-flex min-h-11 items-center rounded-full border border-emerald-core/40 bg-emerald-core/10 px-5 text-[11px] font-bold text-emerald-glow transition-colors hover:bg-emerald-core/20 focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none",
            capsLabel(rtl, "tracking-[0.18em]"),
          )}
        >
          {t("sessions.reviewNudge.gotIt")}
        </button>
      </div>
    </section>
  );
}
