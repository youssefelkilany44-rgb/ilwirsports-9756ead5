/**
 * Non-blocking onboarding invitation for commerce surfaces.
 *
 * A shopper who arrives from a reel, a bio link or a referral signup must be
 * able to look at a product, add it to a cart and check out without finishing a
 * six-step identity flow first. The tabs layout used to redirect those accounts
 * away from /store and /product/*; it shows this instead, so the flow stays one
 * tap away and nothing stands between the person and the product.
 *
 * Dismissal is per tab session and per account: closing it is a "not now", not
 * a permanent opt-out, and it never hides the profile prompt for good.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Sparkles, X } from "lucide-react";

const DISMISS_KEY = "ilwir:onboarding-invite:dismissed";

export function OnboardingInviteBanner({
  userId,
  redirectTo,
}: {
  userId: string | null;
  redirectTo: string;
}) {
  const storageKey = `${DISMISS_KEY}:${userId ?? "anon"}`;
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.sessionStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  if (dismissed) return null;

  const dismiss = () => {
    try {
      window.sessionStorage.setItem(storageKey, "1");
    } catch {
      /* storage denied — the banner simply stays for this render */
    }
    setDismissed(true);
  };

  return (
    <section
      role="status"
      data-testid="onboarding-invite"
      className="mx-auto mt-3 flex max-w-6xl items-start gap-3 rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-pearl"
    >
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
      <div className="flex-1">
        <p className="font-semibold">Finish your profile when you are ready.</p>
        <p className="mt-0.5 text-xs text-mist">
          You can browse and buy now. Adding your details keeps your orders, rewards and session
          history in one place.
        </p>
        <Link
          to={"/onboarding" as never}
          search={{ redirect: redirectTo } as never}
          className="mt-2 inline-flex min-h-11 items-center text-xs font-bold uppercase tracking-wide text-gold underline"
        >
          Finish profile
        </Link>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        data-testid="onboarding-invite-dismiss"
        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-mist hover:bg-white/10"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
}
