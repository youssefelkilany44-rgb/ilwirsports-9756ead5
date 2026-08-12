import { useEffect } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { goBackOr } from "@/lib/safe-back";
import { getFriendlyDataError } from "@/lib/data-errors";
import { trackPermissionDenied } from "@/lib/permission-denied-analytics";

/**
 * Shared inline renderer for permission-denied / auth errors. Picks heading,
 * copy and CTA from `getFriendlyDataError` so every sub-case (login,
 * join-club, host-only, contact-support) renders consistently.
 */
export function PermissionDeniedView({
  error,
  clubId,
  resource,
  onBack,
}: {
  error: unknown;
  clubId?: string;
  resource?: string;
  onBack?: () => void;
}) {
  const f = getFriendlyDataError(error);
  const navigate = useNavigate();
  const handleBack = () => (onBack ? onBack() : goBackOr(() => navigate({ to: "/" })));

  useEffect(() => {
    trackPermissionDenied(error, { resource });
  }, [error, resource]);

  const cta = (() => {
    switch (f.intent) {
      case "login":
        return (
          <Link
            to="/login"
            data-testid="permission-cta-login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-pearl px-6 font-display text-sm font-bold uppercase tracking-[0.18em] text-ink"
          >
            {f.actionLabel}
          </Link>
        );
      case "join-club":
        return clubId ? (
          <Link
            to="/clubs/$clubId"
            params={{ clubId }}
            data-testid="permission-cta-join-club"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-500 px-6 font-display text-sm font-bold uppercase tracking-[0.18em] text-ink"
          >
            {f.actionLabel}
          </Link>
        ) : (
          <Link
            to="/clubs"
            data-testid="permission-cta-join-club"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-500 px-6 font-display text-sm font-bold uppercase tracking-[0.18em] text-ink"
          >
            Discover clubs
          </Link>
        );
      case "host-only":
        return (
          <button
            type="button"
            onClick={handleBack}
            data-testid="permission-cta-host-back"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-border bg-card/60 px-6 font-display text-sm font-bold uppercase tracking-[0.18em] text-pearl"
          >
            {f.actionLabel}
          </button>
        );
      case "contact-support":
      default:
        return (
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={handleBack}
              data-testid="permission-cta-back"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-border bg-card/60 px-6 font-display text-sm font-bold uppercase tracking-[0.18em] text-pearl"
            >
              Go back
            </button>
            <a
              href="mailto:support@ilwirsports.app"
              data-testid="permission-cta-support"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-pearl px-6 font-display text-sm font-bold uppercase tracking-[0.18em] text-ink"
            >
              {f.actionLabel}
            </a>
          </div>
        );
    }
  })();

  return (
    <div
      role="alert"
      aria-live="polite"
      data-testid="permission-denied-view"
      data-intent={f.intent}
      data-code={f.code}
      className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-card/60 p-6 text-center"
    >
      <h2 className="font-display text-xl font-bold text-pearl">{f.heading}</h2>
      <p className="text-[13px] leading-relaxed text-mist">{f.userMessage}</p>
      <div className="mt-2">{cta}</div>
    </div>
  );
}
