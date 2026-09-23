import { Link } from "@tanstack/react-router";

/**
 * Shared recovery fallback rendered by `ReportingErrorBoundary` on the
 * Sessions / Clubs / Invite screens. Mirrors the original Sessions fallback
 * so a runtime error on any tab never freezes navigation — the user always
 * has "Try again" + "Go home" as escape hatches.
 */
export function TabErrorFallback({
  error,
  reset,
  label,
}: {
  error: Error;
  reset: () => void;
  label: string;
}) {
  // RT-03: error.message on these tabs can carry PostgREST/RLS/serverFn
  // internals (anonymous 401s proved this on /clubs + /notifications +
  // /tournaments). Raw detail renders in DEV builds only; production shows
  // the generic recovery copy. Full detail still reaches operators through
  // the root errorComponent reporting path.
  const showDetail = !!import.meta.env?.DEV;
  return (
    <section
      role="alert"
      aria-live="assertive"
      className="mx-auto flex max-w-screen-sm flex-col items-center gap-4 px-6 py-16 text-center"
    >
      <h2 className="text-lg font-semibold text-pearl">Something went wrong on {label}</h2>
      <p className="max-w-xs text-sm text-mist">
        The screen hit an unexpected error. Your other tabs are still working — try again, or jump
        home.
      </p>
      {showDetail && (
        <pre className="max-w-full overflow-hidden text-[10px] text-mist">{error.message}</pre>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={reset}
          className="rounded-full bg-pearl px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-onyx"
        >
          Try again
        </button>
        <Link
          to="/"
          className="rounded-full border border-pearl/30 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-pearl"
        >
          Go home
        </Link>
      </div>
    </section>
  );
}
