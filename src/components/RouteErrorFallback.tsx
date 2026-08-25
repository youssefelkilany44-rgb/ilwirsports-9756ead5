/**
 * Shared route-level error fallback. Used by `errorComponent` on detail
 * routes (sessions, venues, clubs, tournaments) so a loader failure stays
 * scoped to the route instead of bubbling to the root error screen and
 * blanking the app. Quietly reports via reportClientError — never shows the
 * raw error message to the user.
 */
import { useEffect, useRef } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { reportClientError } from "@/lib/error-reporter";
import { track } from "@/lib/analytics";

type CtaPrimary =
  | { kind: "retry"; label?: string }
  | { kind: "link"; to: string; label: string; params?: Record<string, string> };

/**
 * Strip token-like substrings (JWTs, bearer tokens, long hex/base64 secrets,
 * URL query secrets) from any string before it is sent to the error reporter.
 * Always returns `[redacted]` for the masked spans so payloads never include
 * raw error messages with embedded credentials.
 */
function redactSensitive<T extends string | null | undefined>(value: T): T {
  if (value == null) return value;
  let out = String(value);
  // JWT-shaped: xxx.yyy.zzz
  out = out.replace(
    /\b[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    "[redacted]",
  );
  // bearer/authorization headers
  out = out.replace(
    /\b(bearer|token|authorization|apikey|api[-_ ]?key)\s*[:=]\s*[^\s'"`]+/gi,
    "$1=[redacted]",
  );
  // long opaque tokens (24+ chars, alnum + _-)
  out = out.replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[redacted]");
  // common secret query params
  out = out.replace(
    /([?&](?:access_token|refresh_token|api_key|token|key)=)[^&\s]+/gi,
    "$1[redacted]",
  );
  return out as T;
}

interface Props {
  source: string;
  error: unknown;
  reset: () => void;
  title: string;
  description?: string;
  /** Primary CTA. Defaults to a Retry button that re-invalidates the loader. */
  primary?: CtaPrimary;
  /** Optional secondary CTA shown next to primary. */
  secondary?: CtaPrimary;
}

export function RouteErrorFallback({
  source,
  error,
  reset,
  title,
  description,
  primary = { kind: "retry" },
  secondary,
}: Props) {
  const router = useRouter();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const e = error as { message?: string; stack?: string } | null;
    void reportClientError({
      source,
      message: redactSensitive(e?.message ?? String(error ?? "route loader error")),
      stack: redactSensitive(e?.stack ?? null),
      route: typeof window !== "undefined" ? window.location.pathname : null,
    });
    track("route_error_shown", { source });
  }, [source, error]);

  // Move focus to the heading so screen readers announce the error state.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const handleRetry = (ctaLabel: string) => {
    track("route_error_cta_click", { source, cta: "retry", label: ctaLabel });
    reset();
    void router.invalidate();
  };

  const handleLinkClick = (ctaLabel: string, to: string) => {
    track("route_error_cta_click", { source, cta: "link", label: ctaLabel, to });
  };

  const renderCta = (cta: CtaPrimary, variant: "primary" | "secondary") => {
    const base =
      "inline-flex items-center justify-center rounded-full px-5 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background";
    const styles =
      variant === "primary"
        ? "bg-white text-[#0A0A0A] hover:bg-white/90"
        : "border border-white/15 text-white hover:bg-white/5";
    if (cta.kind === "retry") {
      const label = cta.label ?? "Retry";
      return (
        <button
          type="button"
          onClick={() => handleRetry(label)}
          className={`${base} ${styles}`}
          aria-label={`${label} loading this page`}
          data-testid="route-error-retry"
        >
          {label}
        </button>
      );
    }
    return (
      <Link
        to={cta.to as never}
        params={cta.params as never}
        className={`${base} ${styles}`}
        aria-label={cta.label}
        onClick={() => handleLinkClick(cta.label, cta.to)}
        data-testid="route-error-link"
      >
        {cta.label}
      </Link>
    );
  };

  return (
    <div
      className="min-h-[60vh] bg-background text-white"
      role="alert"
      aria-live="assertive"
      aria-labelledby="route-error-title"
    >
      <div className="mx-auto flex max-w-md flex-col items-center justify-center px-6 py-16 text-center">
        <div
          className="mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-2xl"
          aria-hidden="true"
        >
          ⚠️
        </div>
        <h1
          id="route-error-title"
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight focus:outline-none"
        >
          {title}
        </h1>
        {description ? <p className="mt-2 text-sm text-white/60">{description}</p> : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {renderCta(primary, "primary")}
          {secondary ? renderCta(secondary, "secondary") : null}
        </div>
      </div>
    </div>
  );
}
