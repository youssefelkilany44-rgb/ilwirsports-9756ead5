/**
 * Spec 023 RN-1b: the call to action for a joined or attended player after the session has ended, until they
 * have reviewed. It explains that community review-attested attendance is distinct from QR verification, and when reviews close. Same-origin
 * review pages open through the router. Once the player has reviewed, a short thank-you replaces the button.
 * Not wired into any route yet.
 */
import { useId } from "react";
import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { APP_ORIGIN } from "@/lib/routes";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PREMIUM_ACTION_SURFACE } from "@/components/layout/FloatingActionButton";
import {
  capsLabel,
  formatReviewNudgeWhen,
  internalPathFor,
  isShareableReviewUrl,
} from "@/components/sessions/review/review-nudge-utils";

export type PlayerReviewCtaProps = {
  /** The session's review link. The card renders nothing when it is empty or unsafe and the player has not reviewed. */
  reviewUrl: string;
  /** ISO instant the review window closes. The closing line is omitted when this is not a valid date. */
  windowEndsAt: string | null;
  /** True once this player has reviewed. The button is replaced by a thank-you. */
  alreadyReviewed: boolean;
  className?: string;
};

export function PlayerReviewCta({
  reviewUrl,
  windowEndsAt,
  alreadyReviewed,
  className,
}: PlayerReviewCtaProps) {
  const { t, locale, dir } = useI18n();
  const titleId = useId();
  const rtl = dir === "rtl";

  if (alreadyReviewed) {
    return (
      <section
        aria-labelledby={titleId}
        data-review-nudge="player-thanks"
        className={cn("rounded-3xl border border-emerald-core/30 bg-card/60 p-5", className)}
      >
        <h2 id={titleId} className="text-[14px] font-semibold leading-snug text-pearl">
          {t("sessions.reviewNudge.cta.thanks")}
        </h2>
      </section>
    );
  }

  if (!isShareableReviewUrl(reviewUrl)) return null;

  const closesWhen = formatReviewNudgeWhen(windowEndsAt, locale);
  const routerPath = internalPathFor(reviewUrl, APP_ORIGIN);
  const buttonClass = cn(
    "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[12px] font-bold sm:w-auto",
    capsLabel(rtl, "tracking-[0.2em]"),
    PREMIUM_ACTION_SURFACE,
  );
  const buttonContent = (
    <>
      <Star className="h-4 w-4 shrink-0" aria-hidden />
      {t("sessions.reviewNudge.cta.button")}
    </>
  );

  return (
    <section
      aria-labelledby={titleId}
      data-review-nudge="player-cta"
      className={cn("rounded-3xl border border-border bg-card/60 p-5", className)}
    >
      <h2 id={titleId} className="text-[15px] font-semibold leading-snug text-pearl">
        {t("sessions.reviewNudge.cta.title")}
      </h2>
      <p className="mt-2 text-[13px] leading-relaxed text-mist">
        {t("sessions.reviewNudge.earnsXp")}
      </p>
      {closesWhen ? (
        <p className="mt-2 text-[11px] text-mist">
          <time dateTime={windowEndsAt ?? undefined}>
            {t("sessions.reviewNudge.closes", { when: closesWhen })}
          </time>
        </p>
      ) : null}

      <div className="mt-4">
        {routerPath !== null ? (
          <Link to={routerPath as never} className={buttonClass}>
            {buttonContent}
          </Link>
        ) : (
          <a href={reviewUrl} className={buttonClass}>
            {buttonContent}
          </a>
        )}
      </div>
    </section>
  );
}
