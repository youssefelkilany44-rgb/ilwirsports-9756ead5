/**
 * Spec 023 FR-024 — the "Reviews / recap" card on the session page, shown after the session ends
 * to the host and to players: the review link, Copy, Share to WhatsApp, and the session story.
 *
 * XP: "Review and earn +10 XP" only when the viewer has a verified check-in. `hasVerifiedCheckIn`
 * is the page's `canReview` from getSessionReviewState, which is true only when reviewEligibility
 * confirms attended + attended_at (the same rule the review RPC and the +10 XP trigger use).
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Check, Copy, MessageCircle } from "lucide-react";

import { APP_ORIGIN } from "@/lib/routes";

// T20: move to i18n
const COPY = {
  xp: "Review and earn +10 XP",
  leave: "Leave a review",
  thanks: "Thanks. Your review is in.",
  host: "Share the review link with your players.",
  linkLabel: "Review link",
  copy: "Copy link",
  copied: "Link copied",
  copyFailed: "Couldn't copy. Select the link above and copy it.",
  whatsapp: "Share to WhatsApp",
  story: "Read the session story",
  whatsappIntro: (title: string) => `Review ${title} on ILWIR SPORTS:`,
};

export type SessionReviewCardProps = {
  sessionId: string;
  sessionTitle: string;
  sessionSlug: string | null;
  /** True once the session has ended (and was not cancelled). The card renders nothing before that. */
  ended: boolean;
  isHost: boolean;
  /** Page's `reviewState.canReview`: a verified check-in inside the review window. */
  hasVerifiedCheckIn: boolean;
  alreadyReviewed: boolean;
};

export function SessionReviewCard({
  sessionId,
  sessionTitle,
  sessionSlug,
  ended,
  isHost,
  hasVerifiedCheckIn,
  alreadyReviewed,
}: SessionReviewCardProps) {
  const [copyState, setCopyState] = useState<"idle" | "done" | "failed">("idle");

  const story = useQuery({
    queryKey: ["session-story-link", sessionId],
    enabled: ended && !!sessionId,
    staleTime: 60_000,
    queryFn: async () => {
      try {
        // Loaded on demand so the auth middleware stays out of the session page's static imports.
        const { getSessionStoryLink } =
          await import("@/lib/session-article/session-article.functions");
        return (await getSessionStoryLink({ data: { session_id: sessionId } })) ?? null;
      } catch {
        return null;
      }
    },
  });

  if (!ended) return null;

  const reviewPath = sessionSlug
    ? `/session/${encodeURIComponent(sessionSlug)}/review`
    : `/sessions/${encodeURIComponent(sessionId)}/review`;
  const reviewUrl = `${APP_ORIGIN}${reviewPath}`;
  const whatsappText = `${COPY.whatsappIntro(sessionTitle)} ${reviewUrl}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
  const storyUrl = story.data?.article_url ?? null;

  const label = isHost
    ? COPY.host
    : alreadyReviewed
      ? COPY.thanks
      : hasVerifiedCheckIn
        ? COPY.xp
        : COPY.leave;

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(reviewUrl);
      setCopyState("done");
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <div
      className="rounded-2xl border border-border bg-card/60 p-4"
      data-testid="session-review-card"
    >
      <p className="text-[12px] font-semibold text-pearl">{label}</p>

      <input
        id={`review-link-${sessionId}`}
        aria-label={COPY.linkLabel}
        className="mt-3 min-h-11 w-full rounded-xl border border-border bg-background/60 px-3 text-[13px] text-pearl"
        readOnly
        value={reviewUrl}
        onFocus={(e) => e.currentTarget.select()}
      />

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-background/40 px-4 text-[11px] font-bold uppercase tracking-[0.18em] text-pearl transition-colors hover:border-emerald-core/60"
        >
          {copyState === "done" ? (
            <Check className="h-3.5 w-3.5 text-emerald-glow" aria-hidden />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden />
          )}
          {copyState === "done" ? COPY.copied : COPY.copy}
        </button>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow transition-colors hover:bg-emerald-core/20"
        >
          <MessageCircle className="h-3.5 w-3.5" aria-hidden />
          {COPY.whatsapp}
        </a>
      </div>

      <p role="status" aria-live="polite" className="mt-2 min-h-[1rem] text-[11px] text-mist">
        {copyState === "failed" ? COPY.copyFailed : ""}
      </p>

      {storyUrl ? (
        <a
          href={storyUrl}
          className="mt-2 inline-flex min-h-11 items-center gap-2 text-[12px] font-semibold text-gold underline-offset-4 hover:underline"
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden />
          {COPY.story}
        </a>
      ) : null}
    </div>
  );
}
