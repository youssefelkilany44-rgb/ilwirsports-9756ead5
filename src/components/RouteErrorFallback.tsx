/**
 * Shared route-level error fallback. Used by `errorComponent` on detail
 * routes (sessions, venues, clubs, tournaments) so a loader failure stays
 * scoped to the route instead of bubbling to the root error screen and
 * blanking the app. Quietly reports via reportClientError — never shows the
 * raw error message to the user.
 */
import { useEffect } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { reportClientError } from "@/lib/error-reporter";

type CtaPrimary =
  | { kind: "retry"; label?: string }
  | { kind: "link"; to: string; label: string; params?: Record<string, string> };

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

  useEffect(() => {
    const e = error as { message?: string; stack?: string } | null;
    void reportClientError({
      source,
      message: e?.message ?? String(error ?? "route loader error"),
      stack: e?.stack ?? null,
      route: typeof window !== "undefined" ? window.location.pathname : null,
    });
  }, [source, error]);

  const handleRetry = () => {
    reset();
    void router.invalidate();
  };

  const renderCta = (cta: CtaPrimary, variant: "primary" | "secondary") => {
    const base =
      "inline-flex items-center justify-center rounded-full px-5 py-2.5 text-sm font-semibold transition-colors";
    const styles =
      variant === "primary"
        ? "bg-white text-[#0A0A0A] hover:bg-white/90"
        : "border border-white/15 text-white hover:bg-white/5";
    if (cta.kind === "retry") {
      return (
        <button type="button" onClick={handleRetry} className={`${base} ${styles}`}>
          {cta.label ?? "Retry"}
        </button>
      );
    }
    return (
      <Link
        // @ts-expect-error — dynamic `to` from caller; routes are validated upstream.
        to={cta.to}
        params={cta.params as never}
        className={`${base} ${styles}`}
      >
        {cta.label}
      </Link>
    );
  };

  return (
    <div className="min-h-[60vh] bg-[#0A0A0A] text-white">
      <div className="mx-auto flex max-w-md flex-col items-center justify-center px-6 py-16 text-center">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-2xl">
          ⚠️
        </div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description ? (
          <p className="mt-2 text-sm text-white/60">{description}</p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {renderCta(primary, "primary")}
          {secondary ? renderCta(secondary, "secondary") : null}
        </div>
      </div>
    </div>
  );
}
