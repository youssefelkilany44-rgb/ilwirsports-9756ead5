import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { track } from "@/lib/analytics";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/pro-insights")({
  head: () => ({
    meta: [
      { title: "Pro insights — ILWIR Sports" },
      {
        name: "description",
        content: "Pro-only analytics for ILWIR Sports leagues — coming soon.",
      },
      // Thin coming-soon page: keep it crawlable-follow but out of the index
      // until real Pro analytics content ships (AdSense low-value-content gate).
      { name: "robots", content: "noindex, follow" },
      { property: "og:title", content: "Pro insights — ILWIR Sports" },
      {
        property: "og:description",
        content: "Pro-only analytics for ILWIR Sports leagues — coming soon.",
      },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/pro-insights" }],
  }),
  component: ProInsightsPage,
  errorComponent: ProInsightsError,
});

function ProInsightsError({ reset }: { reset?: () => void }) {
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    track("pro_insights.error", { stage: "render" });
  }, []);
  return (
    <main
      role="alert"
      className="min-h-dvh bg-background text-pearl"
      style={{ paddingBottom: "calc(var(--bottom-nav-h, 0px) + 1.25rem)" }}
    >
      <div className="mx-auto max-w-md px-4 pt-16 text-center">
        <div
          aria-hidden="true"
          className="mx-auto grid size-14 place-items-center rounded-full border border-white/10 bg-white/[0.04]"
        >
          <AlertTriangle className="size-6 text-[oklch(0.85_0.18_310)]" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold">Pro insights couldn't load</h1>
        <p className="mt-2 text-sm text-pearl/70">
          Something went wrong rendering this page. Please try again — your Pro membership isn't
          affected.
        </p>
        <div className="mt-5 flex items-center justify-center gap-2">
          {reset && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => {
                track("pro_insights.error_retry");
                setRetrying(true);
                setTimeout(() => {
                  setRetrying(false);
                  reset();
                }, 250);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-glow px-4 py-2 text-xs font-semibold text-[#06090a] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {retrying ? "Retrying…" : "Try again"}
            </button>
          )}
          <Link
            to="/leagues"
            className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs text-pearl hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            Back to leagues
          </Link>
        </div>
      </div>
    </main>
  );
}

function ProInsightsPage() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    track("pro_insights.loading");
    const t = setTimeout(() => {
      setReady(true);
      track("pro_insights.ready");
    }, 180);
    return () => clearTimeout(t);
  }, []);

  return (
    <main
      className="min-h-dvh bg-background text-pearl"
      style={{ paddingBottom: "calc(var(--bottom-nav-h, 0px) + 1.25rem)" }}
    >
      <div className="mx-auto max-w-2xl px-4 pt-6">
        <Link
          to="/leagues"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-mist hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" /> Back to leagues
        </Link>

        {!ready ? (
          <div role="status" aria-label="Loading Pro insights" className="mt-6 space-y-4">
            <div className="h-48 rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.06] to-white/[0.02] motion-safe:animate-pulse motion-reduce:animate-none" />
            <div className="h-4 w-2/3 rounded-full bg-white/[0.06] motion-safe:animate-pulse motion-reduce:animate-none" />
            <div className="h-4 w-1/2 rounded-full bg-white/[0.06] motion-safe:animate-pulse motion-reduce:animate-none" />
            <span className="sr-only">Loading…</span>
          </div>
        ) : (
          <section
            aria-labelledby="pro-insights-title"
            className="relative mt-6 overflow-hidden rounded-3xl border border-[oklch(0.78_0.18_310_/_0.4)] bg-gradient-to-br from-[oklch(0.18_0.08_280)] via-[oklch(0.14_0.06_300)] to-[oklch(0.16_0.10_320)] p-8 shadow-[0_4px_32px_oklch(0.6_0.22_310_/_0.22),inset_0_1px_0_oklch(0.85_0.15_310_/_0.2)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full bg-[oklch(0.7_0.22_320_/_0.3)] blur-3xl"
            />
            <div className="relative">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[oklch(0.85_0.18_310_/_0.5)] bg-[oklch(0.7_0.22_320_/_0.15)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-[oklch(0.9_0.12_310)]">
                <DiamondIcon className="size-3" aria-hidden="true" /> Pro
              </span>
              <h1
                id="pro-insights-title"
                className="mt-4 font-display text-3xl font-bold text-pearl"
              >
                Pro insights — coming soon
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-pearl/75">
                Division win-rate trends, opponent strength curves, Honours velocity charts, and
                head-to-head matchup analytics — built exclusively for Pro members. We're polishing
                the experience now.
              </p>
              <ul className="mt-5 space-y-2 text-sm text-pearl/80">
                <li className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-1 size-1.5 rounded-full bg-[oklch(0.85_0.18_310)]"
                  />{" "}
                  Live division ranking velocity
                </li>
                <li className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-1 size-1.5 rounded-full bg-[oklch(0.85_0.18_310)]"
                  />{" "}
                  Opponent strength-of-schedule curves
                </li>
                <li className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-1 size-1.5 rounded-full bg-[oklch(0.85_0.18_310)]"
                  />{" "}
                  Head-to-head matchup intelligence
                </li>
              </ul>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
