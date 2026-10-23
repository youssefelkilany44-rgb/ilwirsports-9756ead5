import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Star } from "lucide-react";

const REVIEW_TAGS = ["Organised", "Fair play", "Good level", "Welcoming", "Great venue"] as const;

export type SessionReviewDraft = {
  sessionId: string;
  stars: number;
  tags: string[];
  reviewText: string;
  consentPublic: boolean;
};

export type SessionReviewFormProps = {
  sessionId: string;
  onSubmit: (draft: SessionReviewDraft) => Promise<void> | void;
  xpAmount?: number;
  disabled?: boolean;
};

export function SessionReviewForm({
  sessionId,
  onSubmit,
  xpAmount = 10,
  disabled = false,
}: SessionReviewFormProps) {
  const reduceMotion = useReducedMotion();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [reviewText, setReviewText] = useState("");
  const [consentPublic, setConsentPublic] = useState(false);
  const [status, setStatus] = useState("No rating selected");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const selectStars = (nextStars: number) => {
    setStars(nextStars);
    setError("");
    setStatus(`${nextStars} out of 5 stars`);
  };

  const toggleTag = (tag: string) => {
    setTags((current) => (current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag]));
  };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || submitted) return;
    if (stars === 0) {
      setError("Choose a star rating before sending your review.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      await onSubmit({
        sessionId,
        stars,
        tags,
        reviewText: reviewText.trim(),
        consentPublic,
      });
      setSubmitted(true);
      setStatus(`Review saved. You earned ${xpAmount} XP for honest feedback.`);
    } catch {
      setError("We couldn't save your review. Please try again.");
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
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-gold/80">After the session</p>
          <h2 id="session-review-title" className="mt-1 text-xl font-bold text-pearl">
            Share your session review
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-mist">
            Tell players what the session was like. Honest feedback earns {xpAmount} XP, whatever your rating.
          </p>
        </header>

        <fieldset>
          <legend className="text-sm font-semibold text-pearl">Rating</legend>
          <div className="mt-2 flex flex-wrap gap-1">
            {Array.from({ length: 5 }, (_, index) => {
              const value = index + 1;
              const selected = value === stars;
              return (
                <motion.button
                  key={value}
                  type="button"
                  whileHover={reduceMotion ? undefined : { scale: 1.05 }}
                  whileTap={reduceMotion ? undefined : { scale: 0.94 }}
                  transition={{ duration: 0.14 }}
                  aria-label={`Rate ${value} star${value === 1 ? "" : "s"}`}
                  aria-pressed={selected}
                  onClick={() => selectStars(value)}
                  disabled={disabled || busy || submitted}
                  className={`grid min-h-11 min-w-11 place-items-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected ? "border-gold bg-gold/20 text-gold" : "border-border/60 text-mist hover:border-gold/50 hover:text-gold"
                  }`}
                >
                  <Star aria-hidden="true" className={`h-5 w-5 ${selected ? "fill-current" : ""}`} />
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
                    selected ? "border-emerald-200 bg-emerald-200/15 text-emerald-100" : "border-border/60 text-mist hover:border-emerald-200/60 hover:text-pearl"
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
            className="mt-2 min-h-28 w-full resize-y rounded-xl border border-border/60 bg-background/60 p-3 text-sm text-pearl placeholder:text-mist/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200 disabled:cursor-not-allowed disabled:opacity-60"
          />
          <p className="mt-1 text-end text-xs text-mist">{reviewText.length}/500</p>
        </div>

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
          <p className="text-xs leading-relaxed text-mist">Your rating stays tied to this attended session.</p>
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
        {error ? (
          <p role="alert" className="text-sm text-red-200">
            {error}
          </p>
        ) : null}
      </form>
    </motion.section>
  );
}
