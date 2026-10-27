/**
 * Spec 023 RN-1b: the host's share card, shown after the session has ended. The progress line uses only the
 * counts it is given, and is hidden when nobody has joined. The primary action shares a WhatsApp message that
 * names the session and the link and says players earn XP. Copy announces through a live region, and when the
 * clipboard fails the link stays visible and selectable. Not wired into any route yet.
 */
import { useId, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PREMIUM_ACTION_SURFACE } from "@/components/layout/FloatingActionButton";
import {
  buildReviewShareMessage,
  buildWhatsAppShareHref,
  capsLabel,
  copyTextToClipboard,
  formatReviewNudgeWhen,
  isShareableReviewUrl,
  reviewProgressCounts,
} from "@/components/sessions/review/review-nudge-utils";

export type HostReviewShareCardProps = {
  sessionTitle: string;
  /** The session's review link. The card renders nothing when it is empty or unsafe. */
  reviewUrl: string;
  /** Actual joined/attended player count; the progress line is hidden when this is zero. */
  joinedCount: number | null;
  /** Actual count of reviewed joined players, or null when no complete authoritative count is available. */
  reviewedCount: number | null;
  /** ISO instant the review window closes. The closing line is omitted when this is not a valid date. */
  windowEndsAt: string | null;
  className?: string;
};

export function HostReviewShareCard({
  sessionTitle,
  reviewUrl,
  joinedCount,
  reviewedCount,
  windowEndsAt,
  className,
}: HostReviewShareCardProps) {
  const { t, locale, dir } = useI18n();
  const titleId = useId();
  const inputId = useId();
  const [copyState, setCopyState] = useState<"idle" | "done" | "failed">("idle");

  if (!isShareableReviewUrl(reviewUrl)) return null;

  const rtl = dir === "rtl";
  const { joined, reviewed } = reviewProgressCounts(joinedCount ?? 0, reviewedCount);
  const message = buildReviewShareMessage({ title: sessionTitle, url: reviewUrl, t });
  const whatsappHref = buildWhatsAppShareHref(message);
  const closesWhen = formatReviewNudgeWhen(windowEndsAt, locale);

  const onCopy = async () => {
    const copied = await copyTextToClipboard(reviewUrl);
    setCopyState(copied ? "done" : "failed");
  };

  const status =
    copyState === "done"
      ? t("sessions.reviewNudge.share.copied")
      : copyState === "failed"
        ? t("sessions.reviewNudge.share.copyFailed")
        : "";

  return (
    <section
      aria-labelledby={titleId}
      data-review-nudge="host-share"
      className={cn("rounded-3xl border border-border bg-card/60 p-5", className)}
    >
      <p
        className={cn(
          "text-[10px] font-bold text-emerald-glow",
          capsLabel(rtl, "tracking-[0.3em]"),
        )}
      >
        {t("sessions.reviewNudge.share.eyebrow")}
      </p>
      <h2 id={titleId} className="mt-1 text-[15px] font-semibold leading-snug text-pearl">
        {t("sessions.reviewNudge.share.title")}
      </h2>
      <p className="mt-2 text-[13px] leading-relaxed text-mist">
        {t("sessions.reviewNudge.share.body")}
      </p>

      {reviewedCount !== null && joinedCount !== null && joined > 0 ? (
        <p className="mt-4 text-[13px] font-semibold text-pearl">
          {t("sessions.reviewNudge.progress", { count: joined, reviewed })}
        </p>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[12px] font-bold sm:w-auto",
            capsLabel(rtl, "tracking-[0.2em]"),
            PREMIUM_ACTION_SURFACE,
          )}
        >
          <MessageCircle className="h-4 w-4 shrink-0" aria-hidden />
          {t("sessions.reviewNudge.share.whatsapp")}
        </a>
        <button
          type="button"
          onClick={() => {
            void onCopy();
          }}
          className={cn(
            "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border bg-background/40 px-5 text-[12px] font-bold text-pearl transition-colors hover:border-emerald-core/60 focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none sm:w-auto",
            capsLabel(rtl, "tracking-[0.18em]"),
          )}
        >
          {copyState === "done" ? (
            <Check className="h-4 w-4 shrink-0 text-emerald-glow" aria-hidden />
          ) : (
            <Copy className="h-4 w-4 shrink-0" aria-hidden />
          )}
          {t("sessions.reviewNudge.share.copy")}
        </button>
      </div>

      <label htmlFor={inputId} className="mt-4 block text-[11px] font-semibold text-mist">
        {t("sessions.reviewNudge.share.linkLabel")}
      </label>
      <input
        id={inputId}
        dir="ltr"
        readOnly
        value={reviewUrl}
        onFocus={(event) => event.currentTarget.select()}
        className="mt-1.5 min-h-11 w-full rounded-xl border border-border bg-background/60 px-3 text-[13px] text-pearl focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none"
      />

      <p role="status" aria-live="polite" className="mt-2 min-h-[1rem] text-[12px] text-mist">
        {status}
      </p>

      {closesWhen ? (
        <p className="mt-2 text-[11px] text-mist">
          <time dateTime={windowEndsAt ?? undefined}>
            {t("sessions.reviewNudge.closes", { when: closesWhen })}
          </time>
        </p>
      ) : null}
    </section>
  );
}
