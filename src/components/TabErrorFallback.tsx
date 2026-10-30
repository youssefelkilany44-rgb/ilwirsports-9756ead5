import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";

/**
 * Shared recovery fallback rendered by `ReportingErrorBoundary` on the
 * Sessions / Clubs / Store / Invite screens. Mirrors the original Sessions
 * fallback so a runtime error on any tab never freezes navigation — the user
 * always has "Try again" + "Go home" as escape hatches.
 *
 * T051: every sentence and the tab name are locale keys. `labelKey` is a key,
 * not a literal, because callers are module-level route configs and cannot
 * call a hook there.
 */
export function TabErrorFallback({
  error,
  reset,
  labelKey,
}: {
  error: Error;
  reset: () => void;
  labelKey: string;
}) {
  const { t } = useI18n();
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
      <h2 className="text-lg font-semibold text-pearl">
        {t("tabs.fallback.title", { tab: t(labelKey) })}
      </h2>
      <p className="max-w-xs text-sm text-mist">{t("tabs.fallback.body")}</p>
      {showDetail && (
        <pre className="max-w-full overflow-hidden text-[10px] text-mist">{error.message}</pre>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={reset}
          className="rounded-full bg-pearl px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-onyx"
        >
          {t("tabs.fallback.tryAgain")}
        </button>
        <Link
          to="/"
          className="rounded-full border border-pearl/30 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-pearl"
        >
          {t("tabs.fallback.goHome")}
        </Link>
      </div>
    </section>
  );
}
