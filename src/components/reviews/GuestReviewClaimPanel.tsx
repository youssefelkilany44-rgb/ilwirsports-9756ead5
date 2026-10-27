import { useState } from "react";
import { Mail } from "lucide-react";
import { translate, type Locale } from "@/lib/i18n";
import { requestGuestReviewClaim } from "@/lib/session-guest-claim.functions";

export type GuestReviewClaimPanelProps = {
  reviewId: string;
  claimToken: string;
  /** Prefilled with the address the guest just typed. Never stored, never put in a link. */
  defaultEmail?: string;
  locale?: string | null;
};

/**
 * The seven app locales. The review form also speaks zh/ta for its older review copy, but the claim
 * copy ships in the app's own locales, so anything else falls back to English rather than to a key.
 */
const CLAIM_LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const;

function claimLocale(locale?: string | null): Locale {
  const base = (locale ?? "en").trim().toLowerCase().split("-")[0];
  return (CLAIM_LOCALES as readonly string[]).includes(base) ? (base as Locale) : "en";
}

/**
 * RV4 — the post-submit claim on a guest review.
 *
 * One sentence for every guest, and one sentence for every outcome of the request, because the
 * server deliberately cannot tell the page whether an address has an account. The only real signal
 * is an email arriving in an inbox the visitor controls.
 *
 * `translate` is used rather than `useI18n` because this panel is rendered by the review form, which
 * also renders outside the locale provider (the deep-link sheet and its tests), and a claim prompt
 * must never crash the page that just saved a review.
 */
export function GuestReviewClaimPanel({
  reviewId,
  claimToken,
  defaultEmail = "",
  locale,
}: GuestReviewClaimPanelProps) {
  const t = (key: string) => translate(claimLocale(locale), key);
  const [email, setEmail] = useState(defaultEmail);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await requestGuestReviewClaim({
        data: { review_id: reviewId, claim_token: claimToken, guest_email: email.trim() },
      });
    } catch {
      // Identical copy either way: a failure must not hint at whether the address is known.
    } finally {
      setBusy(false);
      setSent(true);
    }
  };

  return (
    <section
      data-testid="guest-review-claim"
      aria-labelledby="guest-review-claim-title"
      className="space-y-3 rounded-xl border border-emerald-300/25 bg-emerald-300/10 p-3.5 text-start"
    >
      <div>
        <h3 id="guest-review-claim-title" className="text-sm font-bold text-emerald-50">
          {t("sessions.review.guest.claimTitle")}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-emerald-100">
          {t("sessions.review.guest.claimBody")}
        </p>
      </div>

      {sent ? (
        <p
          data-testid="guest-review-claim-sent"
          role="status"
          aria-live="polite"
          className="text-xs leading-relaxed text-emerald-50"
        >
          {t("sessions.review.guest.claimSent")}
        </p>
      ) : (
        <div className="space-y-2">
          <label
            htmlFor="guest-review-claim-email"
            className="block text-xs font-semibold text-emerald-50"
          >
            {t("sessions.review.guest.claimEmailLabel")}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="guest-review-claim-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-emerald-200/30 bg-background/70 px-3 text-sm text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
            />
            <button
              type="button"
              onClick={submit}
              disabled={busy || !email.includes("@")}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-emerald-200/40 bg-emerald-300/20 px-4 text-sm font-semibold text-emerald-100 transition-colors hover:bg-emerald-300/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Mail aria-hidden="true" className="h-4 w-4" />
              {t("sessions.review.guest.claimCta")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
