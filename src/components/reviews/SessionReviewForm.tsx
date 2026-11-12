import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Star } from "lucide-react";
import { VerifiedTick } from "@/components/identity/VerifiedTick";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { GuestReviewClaimPanel } from "@/components/reviews/GuestReviewClaimPanel";
import {
  clearReviewDraftFromSessionStorage,
  formatReviewXpCopy,
  getReviewLocaleCopy,
  loadReviewDraftFromSessionStorage,
  REVIEW_XP_AMOUNT,
  saveReviewDraftToSessionStorage,
  type SupportedReviewLocale,
} from "@/lib/review-i18n";
import { createReviewClaimToken, saveReviewClaimToken } from "@/lib/review-claim-token";
import { MAX_REVIEW_PHOTOS } from "@/lib/review-photos";

const REVIEW_TAGS = ["Organised", "Fair play", "Good level", "Welcoming", "Great venue"] as const;

export type ReviewerKind = "verified" | "member" | "guest";

export type SessionReviewDraft = {
  sessionId: string;
  stars: number;
  tags: string[];
  reviewText: string;
  consentPublic: boolean;
  claimAttendance?: boolean;
  reviewerKind?: ReviewerKind;
  guestName?: string;
  guestEmail?: string;
  turnstileToken?: string;
  /** RV4 — the browser-held token that makes this review claimable by its verified email. */
  claimToken?: string;
  photoFiles?: File[];
};

/** RV4 — what a guest submit reports back so the claim can be offered without a reload. */
export type GuestReviewClaim = { reviewId: string; claimToken: string };

/**
 * What a successful submit may report back. The review is already saved when this
 * is returned; `warning` is a non-blocking note (for example, photos that did not upload).
 */
export type SessionReviewSubmitResult = {
  warning?: string | null;
  guestClaim?: GuestReviewClaim | null;
  attendanceClaimed?: boolean;
};

export type SessionReviewFormProps = {
  sessionId: string;
  onSubmit: (
    draft: SessionReviewDraft,
  ) => Promise<SessionReviewSubmitResult | void> | SessionReviewSubmitResult | void;
  xpAmount?: number;
  disabled?: boolean;
  reviewerKind?: ReviewerKind;
  canClaimAttendance?: boolean;
  locale?: SupportedReviewLocale;
  onSignInClick?: () => void;
  photoFiles?: File[];
  onPhotosChange?: (files: File[]) => void;
};

export function VerifiedReviewBadge({ locale = "en" }: { locale?: SupportedReviewLocale }) {
  const copy = getReviewLocaleCopy(locale);
  return (
    <span
      data-testid="verified-review-badge"
      className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-1 text-xs font-semibold text-sky-200"
    >
      <VerifiedTick variant="blue" size="sm" title={copy.verifiedBadge} />
      <span>{copy.verifiedBadge}</span>
    </span>
  );
}

const SAVE_FAILED_COPY = "We couldn't save your review. Please try again.";

export function SessionReviewForm({
  sessionId,
  onSubmit,
  xpAmount = REVIEW_XP_AMOUNT,
  disabled = false,
  reviewerKind,
  canClaimAttendance = false,
  locale = "en",
  onSignInClick,
  photoFiles,
  onPhotosChange,
}: SessionReviewFormProps) {
  const reduceMotion = useReducedMotion();
  const copy = getReviewLocaleCopy(locale);

  // Defaults only. The stored draft is read in an effect, after mount, so the server
  // render and the first client render agree (no hydration mismatch).
  const [stars, setStars] = useState<number>(0);
  const [tags, setTags] = useState<string[]>([]);
  const [reviewText, setReviewText] = useState<string>("");
  const [consentPublic, setConsentPublic] = useState<boolean>(false);
  const [claimAttendance, setClaimAttendance] = useState<boolean>(false);
  const [guestName, setGuestName] = useState<string>("");
  const [guestEmail, setGuestEmail] = useState<string>("");
  // The Turnstile widget is the only source of the token. The server verifies it.
  const [turnstileToken, setTurnstileToken] = useState<string>("");
  const [turnstileKey, setTurnstileKey] = useState<number>(0);
  const [internalPhotos, setInternalPhotos] = useState<File[]>([]);
  const [status, setStatus] = useState<string>("No rating selected");
  const [error, setError] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [guestClaim, setGuestClaim] = useState<GuestReviewClaim | null>(null);
  const draftLoadedRef = useRef(false);

  const activePhotos = photoFiles ?? internalPhotos;

  // Load the saved draft once, after mount.
  useEffect(() => {
    if (draftLoadedRef.current) return;
    draftLoadedRef.current = true;
    const draft = loadReviewDraftFromSessionStorage(sessionId);
    if (!draft) return;
    setStars(draft.stars);
    setTags(draft.tags);
    setReviewText(draft.reviewText);
    setConsentPublic(draft.consentPublic);
    setGuestName(draft.guestName ?? "");
    setGuestEmail(draft.guestEmail ?? "");
    if (draft.stars) setStatus(`${draft.stars} out of 5 stars`);
  }, [sessionId]);

  useEffect(() => {
    if (!draftLoadedRef.current) return;
    if (reviewerKind !== "guest") return;
    if (
      stars === 0 &&
      tags.length === 0 &&
      !reviewText &&
      !consentPublic &&
      !guestName &&
      !guestEmail
    ) {
      return;
    }
    saveReviewDraftToSessionStorage(sessionId, {
      sessionId,
      stars,
      tags,
      reviewText,
      consentPublic,
      guestName,
      guestEmail,
    });
  }, [reviewerKind, sessionId, stars, tags, reviewText, consentPublic, guestName, guestEmail]);

  const selectStars = (nextStars: number) => {
    setStars(nextStars);
    setError("");
    setStatus(`${nextStars} out of 5 stars`);
  };

  const toggleTag = (tag: string) => {
    setTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    );
  };

  const handleSignInClick = () => {
    saveReviewDraftToSessionStorage(sessionId, {
      sessionId,
      stars,
      tags,
      reviewText,
      consentPublic,
      guestName,
      guestEmail,
    });
    onSignInClick?.();
  };

  const handlePhotoInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    if (selected.length > MAX_REVIEW_PHOTOS) {
      setError(`You can attach up to ${MAX_REVIEW_PHOTOS} photos per review.`);
      const capped = selected.slice(0, MAX_REVIEW_PHOTOS);
      setInternalPhotos(capped);
      onPhotosChange?.(capped);
      return;
    }
    setError("");
    setInternalPhotos(selected);
    onPhotosChange?.(selected);
  };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || submitted) return;
    if (stars === 0) {
      setError("Choose a star rating before sending your review.");
      return;
    }

    if (reviewerKind === "guest") {
      if (!guestName.trim()) {
        setError("Enter your name before sending your guest review.");
        return;
      }
      if (!guestEmail.trim() || !guestEmail.includes("@")) {
        setError("Enter a valid email address for guest verification.");
        return;
      }
      if (!turnstileToken.trim()) {
        setError("Complete the Turnstile security check before sending your review.");
        return;
      }
    }

    if (activePhotos.length > MAX_REVIEW_PHOTOS) {
      setError(`You can attach up to ${MAX_REVIEW_PHOTOS} photos per review.`);
      return;
    }

    setBusy(true);
    setError("");
    setWarning(null);
    // RV4 — generated here, in the browser that posts the review. If the platform cannot give us
    // secure randomness the review still posts; it just cannot be claimed later.
    let claimToken: string | undefined;
    if (reviewerKind === "guest") {
      try {
        claimToken = createReviewClaimToken();
      } catch {
        claimToken = undefined;
      }
    }
    try {
      const payload: SessionReviewDraft = {
        sessionId,
        stars,
        tags,
        reviewText: reviewText.trim(),
        consentPublic,
        ...(reviewerKind === "member" && canClaimAttendance && claimAttendance ? { claimAttendance: true } : {}),
        ...(reviewerKind === "guest"
          ? {
              reviewerKind: "guest" as const,
              guestName: guestName.trim(),
              guestEmail: guestEmail.trim(),
              turnstileToken: turnstileToken.trim(),
              ...(claimToken ? { claimToken } : {}),
            }
          : {}),
        ...(activePhotos.length > 0 ? { photoFiles: activePhotos } : {}),
      };
      const result = await onSubmit(payload);
      clearReviewDraftFromSessionStorage(sessionId);
      setSubmitted(true);
      if (result?.warning) setWarning(result.warning);
      if (claimAttendance && !result?.attendanceClaimed) {
        setWarning("Review saved, but the attendance request could not be queued. Ask the host to verify your participation.");
      }
      if (result?.guestClaim) {
        saveReviewClaimToken(result.guestClaim.reviewId, result.guestClaim.claimToken);
        setGuestClaim(result.guestClaim);
      }
      if (reviewerKind === "guest") {
        setStatus("Guest review submitted and queued for verification.");
      } else if (reviewerKind === "member") {
        setStatus(result?.attendanceClaimed
          ? "Review saved. Attendance claim queued for host/staff verification; +40 attendance XP still requires evidence."
          : copy.memberReviewSaved);
      } else {
        setStatus(formatReviewXpCopy(copy.reviewSavedWithXp, xpAmount, locale));
      }
    } catch (err: unknown) {
      const friendly = (err as { friendlyMessage?: unknown } | null)?.friendlyMessage;
      setError(typeof friendly === "string" && friendly ? friendly : SAVE_FAILED_COPY);
      if (reviewerKind === "guest") {
        // A Turnstile token is single-use. Remount the widget so the next try gets a fresh one.
        setTurnstileToken("");
        setTurnstileKey((key) => key + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.section
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
      className="w-full max-w-xl rounded-2xl border border-gold/20 bg-card/80 p-4 text-start shadow-lg shadow-black/10 sm:p-5"
    >
      <form
        aria-labelledby="session-review-title"
        aria-label="Session review"
        dir="auto"
        onSubmit={handleSubmit}
        className="space-y-5 text-start"
      >
        <header>
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-gold/80">
            After the session
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h2 id="session-review-title" className="text-xl font-bold text-pearl">
              Share your session review
            </h2>
            {reviewerKind === "verified" ? <VerifiedReviewBadge locale={locale} /> : null}
            {reviewerKind === "guest" ? (
              <span
                data-testid="guest-review-badge"
                className="inline-flex items-center rounded-full border border-border/60 bg-background/60 px-2.5 py-0.5 text-xs font-semibold text-mist"
              >
                {copy.guestForm.guestBadge}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm leading-relaxed text-mist">
            {reviewerKind === "member"
              ? copy.memberFeedbackPrompt
              : formatReviewXpCopy(copy.honestFeedbackPrompt, xpAmount, locale)}
          </p>

          {reviewerKind === "member" ? (
            <p
              data-testid="unverified-review-tip"
              className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/10 p-3 text-xs leading-relaxed text-amber-100"
            >
              {copy.unverifiedTip}
            </p>
          ) : null}

          {reviewerKind === "guest" ? (
            <div
              data-testid="guest-signin-nudge"
              className="mt-3 flex flex-col gap-2 rounded-xl border border-emerald-300/25 bg-emerald-300/10 p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="text-xs leading-relaxed text-emerald-100">{copy.signInNudge}</p>
              <button
                type="button"
                onClick={handleSignInClick}
                disabled={disabled || busy || submitted}
                className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-emerald-200/40 bg-emerald-300/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-300/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
              >
                {copy.signInCta}
              </button>
            </div>
          ) : null}
        </header>

        <fieldset>
          <legend className="text-sm font-semibold text-pearl">Rating</legend>
          <div className="mt-2 flex flex-wrap gap-1">
            {Array.from({ length: 5 }, (_, index) => {
              const value = index + 1;
              const selected = value === stars;
              const lit = value <= stars;
              return (
                <motion.button
                  key={value}
                  type="button"
                  whileHover={reduceMotion ? undefined : { scale: 1.09, rotateX: -7 }}
                  whileTap={reduceMotion ? undefined : { scale: 0.94 }}
                  transition={{ duration: 0.14 }}
                  aria-label={`Rate ${value} star${value === 1 ? "" : "s"}`}
                  aria-pressed={selected}
                  onClick={() => selectStars(value)}
                  disabled={disabled || busy || submitted}
                  className={`grid min-h-11 min-w-11 place-items-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-60 ${
                    lit
                      ? "border-gold/80 bg-gold/20 text-gold shadow-[0_0_18px_-4px_rgba(245,180,60,0.55),inset_0_1px_0_rgba(255,230,160,0.3)] motion-safe:[transform:perspective(400px)_rotateX(-3deg)]"
                      : "border-border/60 text-mist hover:border-gold/50 hover:text-gold"
                  }`}
                >
                  <Star
                    aria-hidden="true"
                    className={lit ? "h-5 w-5 fill-current drop-shadow-[0_0_5px_rgba(251,191,36,0.65)]" : "h-5 w-5"}
                  />
                </motion.button>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-pearl">What stood out?</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {REVIEW_TAGS.map((tag) => {
              const selected = tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleTag(tag)}
                  disabled={disabled || busy || submitted}
                  className={`min-h-10 rounded-full border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200 disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected
                      ? "border-emerald-200 bg-emerald-200/15 text-emerald-100"
                      : "border-border/60 text-mist hover:border-emerald-200/60 hover:text-pearl"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div>
          <label htmlFor="session-review-text" className="text-sm font-semibold text-pearl">
            Your review <span className="font-normal text-mist">(optional)</span>
          </label>
          <textarea
            id="session-review-text"
            dir="auto"
            value={reviewText}
            maxLength={500}
            onChange={(event) => setReviewText(event.target.value)}
            disabled={disabled || busy || submitted}
            placeholder="What should another player know?"
            className="mt-2 min-h-28 w-full resize-y rounded-xl border border-border/60 bg-background/60 p-3 text-sm text-pearl placeholder:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200 disabled:cursor-not-allowed disabled:opacity-60"
          />
          <p className="mt-1 text-end text-xs text-mist">{reviewText.length}/500</p>
        </div>

        {reviewerKind === "guest" ? (
          <div className="space-y-3 rounded-xl border border-border/60 bg-background/40 p-3.5">
            <div>
              <label
                htmlFor="session-review-guest-name"
                className="block text-xs font-semibold text-pearl"
              >
                {copy.guestForm.guestName}
              </label>
              <input
                id="session-review-guest-name"
                name="guestName"
                type="text"
                dir="auto"
                value={guestName}
                onChange={(event) => setGuestName(event.target.value)}
                disabled={disabled || busy || submitted}
                className="mt-1 min-h-10 w-full rounded-lg border border-border/60 bg-background/70 px-3 text-sm text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
              />
            </div>
            <div>
              <label
                htmlFor="session-review-guest-email"
                className="block text-xs font-semibold text-pearl"
              >
                {copy.guestForm.guestEmail}
              </label>
              <input
                id="session-review-guest-email"
                name="guestEmail"
                type="email"
                value={guestEmail}
                onChange={(event) => setGuestEmail(event.target.value)}
                disabled={disabled || busy || submitted}
                className="mt-1 min-h-10 w-full rounded-lg border border-border/60 bg-background/70 px-3 text-sm text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
              />
            </div>
            <div>
              <p className="block text-xs font-semibold text-pearl">
                {copy.guestForm.turnstileLabel}
              </p>
              <TurnstileWidget
                key={turnstileKey}
                onToken={(token) => setTurnstileToken(token)}
                onExpire={() => setTurnstileToken("")}
                action="guest_session_review"
              />
            </div>
          </div>
        ) : (
          <div>
            <label
              htmlFor="session-review-photos"
              className="block text-sm font-semibold text-pearl"
            >
              Add session photos{" "}
              <span className="font-normal text-mist">(optional, up to {MAX_REVIEW_PHOTOS})</span>
            </label>
            <input
              id="session-review-photos"
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoInputChange}
              disabled={disabled || busy || submitted}
              className="mt-2 block w-full text-xs text-mist file:me-3 file:rounded-lg file:border-0 file:bg-emerald-300/15 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-100"
            />
            <p data-testid="review-memories-disclosure" className="mt-1.5 text-xs text-mist">
              {copy.memoriesSaved}
            </p>
          </div>
        )}

        {reviewerKind === "member" && canClaimAttendance ? (
          <label data-testid="review-attendance-claim" className="flex items-start gap-3 rounded-xl border border-amber-300/30 bg-amber-300/5 p-3 text-sm text-amber-100">
            <input type="checkbox" checked={claimAttendance}
              onChange={(event) => setClaimAttendance(event.target.checked)}
              disabled={disabled || busy || submitted}
              className="mt-1 h-4 w-4 shrink-0 accent-amber-300" />
            <span>I joined and actually played but missed the QR check-in. Submit an attendance claim with this review for independent verification. This does not automatically grant attendance XP or a verified tick.</span>
          </label>
        ) : null}

        <label className="flex min-h-11 items-start gap-3 text-sm text-mist">
          <input
            type="checkbox"
            checked={consentPublic}
            onChange={(event) => setConsentPublic(event.target.checked)}
            disabled={disabled || busy || submitted}
            className="mt-1 h-4 w-4 shrink-0 accent-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
          />
          <span>Share this review publicly with my display name.</span>
        </label>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-mist">
            {reviewerKind === "member"
              ? "Your review is linked to this session. Attendance is verified separately."
              : "Your rating stays tied to this attended session."}
          </p>
          <button
            type="submit"
            disabled={disabled || busy || submitted || stars === 0}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-300 px-5 py-2.5 text-sm font-bold text-emerald-950 transition-colors hover:bg-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Saving…" : submitted ? "Review saved" : "Send review"}
          </button>
        </div>

        <p role="status" aria-live="polite" className="min-h-5 text-sm text-emerald-100">
          {status}
        </p>
        {submitted && reviewerKind === "guest" && guestClaim ? (
          <GuestReviewClaimPanel
            reviewId={guestClaim.reviewId}
            claimToken={guestClaim.claimToken}
            defaultEmail={guestEmail.trim()}
            locale={locale}
          />
        ) : null}
        {warning ? (
          <p data-testid="review-photo-warning" role="status" className="text-sm text-amber-100">
            {warning}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-red-200">
            {error}
          </p>
        ) : null}
      </form>
    </motion.section>
  );
}
