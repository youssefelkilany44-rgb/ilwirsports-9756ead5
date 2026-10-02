/**
 * Deep-link handler for Ask ILWIR walkthroughs.
 *
 *   /deep/walkthrough/<id>?target=<optional>&from=<optional>
 *
 * Guides live in `src/lib/ask-ilwir/walkthrough-guides.ts` with locale
 * fallbacks. This route adds loading + error UI and a "back to source"
 * link so users can always return to where they invoked Ask ILWIR.
 */
import type { ErrorComponentProps } from "@tanstack/react-router";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Loader2, AlertTriangle } from "lucide-react";
import { getGuide, isWalkthroughId } from "@/lib/ask-ilwir/walkthrough-guides";
import { LOADING_TIMEOUT_MS, reportWalkthroughEvent } from "@/lib/ask-ilwir/walkthrough-telemetry";
import { useI18n } from "@/lib/i18n";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/deep/walkthrough/$id")({
  validateSearch: (s: Record<string, unknown>) => ({
    target: typeof s.target === "string" ? s.target : undefined,
    from: typeof s.from === "string" ? s.from : undefined,
  }),
  component: WalkthroughLanding,
  errorComponent: WalkthroughError,
});

function WalkthroughError({ error: rawError, reset }: ErrorComponentProps) {
  const error = rawError instanceof Error ? rawError : new Error(String(rawError));
  useEffect(() => {
    reportWalkthroughEvent({
      event: "fetch_failed",
      id: "",
      extra: { message: error.message },
    });
  }, [error.message]);
  return (
    <main className="mx-auto max-w-md p-6 text-center" role="alert" aria-live="assertive">
      <AlertTriangle className="mx-auto h-6 w-6 text-amber-400" aria-hidden />
      <h1 className="mt-3 font-display text-xl font-bold text-pearl">Guide failed to load</h1>
      {/* RT-03: raw messages can carry backend internals; DEV only. */}
      <p className="mt-2 text-sm text-mist">
        {import.meta.env?.DEV ? error.message || "Something went wrong." : "Something went wrong."}
      </p>
      <button
        type="button"
        onClick={() => {
          reportWalkthroughEvent({ event: "cta_retry", id: "", extra: { source: "error" } });
          reset();
        }}
        className="mt-6 inline-flex items-center gap-1 rounded-full bg-emerald-glow px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-onyx"
      >
        Try again
      </button>
    </main>
  );
}

function WalkthroughLanding() {
  const { id } = Route.useParams();
  const { target, from } = Route.useSearch();
  const router = useRouter();
  const { locale } = useI18n();
  return (
    <WalkthroughView
      id={id}
      target={target}
      from={from}
      locale={locale}
      onNavigate={(to) => router.navigate({ to: to as never }).catch(() => {})}
    />
  );
}

export function WalkthroughView({
  id,
  target,
  from,
  locale,
  onNavigate,
}: {
  id: string;
  target?: string;
  from?: string;
  locale: Parameters<typeof getGuide>[1];
  onNavigate: (to: string) => void;
}) {
  const guide = getGuide(id, locale);
  const valid = isWalkthroughId(id);
  const [navigating, setNavigating] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!valid) {
      reportWalkthroughEvent({ event: "unknown_target", id, target, from, locale: String(locale) });
      return;
    }
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(
        `ilwir:walkthrough:${id}`,
        JSON.stringify({ startedAt: Date.now(), target: target ?? null, from: from ?? null }),
      );
    } catch {
      /* noop */
    }
  }, [id, target, from, valid, locale]);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  const goBack = () => {
    if (from) {
      onNavigate(from);
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
    } else {
      onNavigate("/");
    }
  };

  const handleCtaClick = () => {
    const retry = timedOut;
    setNavigating(true);
    setTimedOut(false);
    reportWalkthroughEvent({
      event: retry ? "cta_retry" : "cta_click",
      id,
      target,
      from,
      locale: String(locale),
      extra: { to: guide?.destination.to },
    });
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      setNavigating(false);
      setTimedOut(true);
      reportWalkthroughEvent({
        event: "cta_timeout",
        id,
        target,
        from,
        locale: String(locale),
        extra: { to: guide?.destination.to, timeoutMs: LOADING_TIMEOUT_MS },
      });
    }, LOADING_TIMEOUT_MS);
  };

  if (!guide) {
    return (
      <main
        className="mx-auto max-w-md p-6 text-center"
        data-testid="walkthrough-empty"
        role="status"
        aria-live="polite"
      >
        <h1 className="font-display text-xl font-bold text-pearl">Guide not found</h1>
        <p className="mt-2 text-sm text-mist">We couldn't find a walkthrough named "{id}".</p>
        <div className="mt-6 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={goBack}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-pearl"
          >
            <ArrowLeft className="h-3 w-3" /> Back
          </button>
          <Link
            to="/ask-ilwir"
            className="inline-flex items-center gap-1 rounded-full bg-emerald-glow px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-onyx"
          >
            Ask ILWIR <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main
      className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center p-6"
      data-testid="walkthrough-landing"
    >
      <button
        type="button"
        onClick={goBack}
        className="mb-3 inline-flex w-fit items-center gap-1 rounded-full border border-white/15 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-mist hover:text-pearl"
        aria-label="Back to previous screen"
      >
        <ArrowLeft className="h-3 w-3" /> Back
      </button>

      <div className="rounded-3xl border border-emerald-glow/30 bg-card/60 p-6 backdrop-blur-xl">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
          <DiamondIcon className="h-3 w-3" /> Ask ILWIR guide
        </div>
        <h1 className="mt-3 font-display text-2xl font-bold text-pearl">{guide.title}</h1>
        <p className="mt-2 text-sm text-mist">{guide.intro}</p>

        <ol className="mt-5 space-y-2 text-sm text-pearl/90">
          {guide.steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-glow/15 text-[11px] font-bold text-emerald-glow">
                {i + 1}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>

        <Link
          to={guide.destination.to as never}
          onClick={handleCtaClick}
          aria-busy={navigating}
          aria-live="polite"
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-emerald-glow px-5 py-3 text-xs font-bold uppercase tracking-[0.2em] text-onyx transition hover:bg-emerald-glow/90 disabled:opacity-70"
          data-testid="walkthrough-cta"
        >
          {navigating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Opening…
            </>
          ) : (
            <>
              {guide.destination.label} <ArrowRight className="h-3.5 w-3.5" />
            </>
          )}
        </Link>

        {timedOut && (
          <p
            role="alert"
            aria-live="assertive"
            data-testid="walkthrough-cta-timeout"
            className="mt-3 text-center text-[11px] text-amber-300"
          >
            Still loading… tap again to retry.
          </p>
        )}

        <p className="mt-3 text-center text-[11px] text-mist">
          You can re-open this guide any time from the Ask ILWIR pill.
        </p>
      </div>
    </main>
  );
}
