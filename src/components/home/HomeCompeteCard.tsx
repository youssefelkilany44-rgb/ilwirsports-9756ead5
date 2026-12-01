import { useIsAdmin } from "@/lib/use-is-admin";
/**
 * HomeCompeteCard — Compete arena entry on the home feed.
 * Premium emerald gradient card surfacing live + open Flex League seasons.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Lock, ShieldCheck, Trophy, Zap } from "lucide-react";
import { getHomeCompeteCounts } from "@/lib/leagues.functions";
import { sportIcon } from "@/lib/sport-icons";
import { useAuthReady } from "@/hooks/use-user-id";
import { useAuth } from "@/lib/auth";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useI18n } from "@/lib/i18n";

const HOME_COMPETE_COUNTS_REV = "server-fn-only-v2";

export function HomeCompeteCard() {
  const { t } = useI18n();
  const { user, isReady } = useAuthReady();
  const isAdmin = useIsAdmin() === true;
  const { reduced } = useMotionPreference();
  const competeFlag = useFeatureFlag("tournaments");
  const competePublicEnabled = competeFlag.enabled;
  const isLockedForPublic = !competePublicEnabled;
  const canEnter = competePublicEnabled || isAdmin;
  const fn = useServerFn(getHomeCompeteCounts);
  const { data } = useQuery({
    // Signed-out visitors render the "New ladders dropping soon" fallback.
    // Query is gated so no raw /rest/v1/league_seasons request ever fires
    // before auth is confirmed. The protected server fn is a defence-in-depth
    // second layer — bearer middleware short-circuits any leak.
    enabled: isReady && !!user && canEnter,
    queryKey: ["home-compete-counts", HOME_COMPETE_COUNTS_REV, user?.id ?? null],
    staleTime: 60_000,
    retry: false,
    queryFn: () => fn(),
  });

  const total = data?.total ?? 0;

  if (!canEnter) {
    return (
      <section
        aria-label="Compete arena — coming soon"
        data-testid="home-compete-locked-card"
        style={{ background: "var(--surface-card-emerald)" }}
        className="relative mx-5 mt-3 overflow-hidden rounded-3xl border border-gold/40 shadow-[0_12px_36px_-10px_oklch(0.76_0.13_85_/_0.3)]"
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
          <div
            className="absolute -right-10 -top-10 h-36 w-36 rounded-full blur-3xl"
            style={{ background: "oklch(0.78 0.14 82 / 0.22)" }}
          />
        </div>
        <div className="relative p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-gold-ink">
              <Zap aria-hidden className="h-3 w-3" strokeWidth={2.6} /> {t("home.compete.label")}
            </p>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-gold/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold-ink">
              <Lock className="h-3 w-3" aria-hidden />
              <span className={reduced ? undefined : "ilwir-live-shimmer"}>Coming Soon</span>
            </span>
          </div>

          <h2 className="mt-2 font-display text-[22px] font-black leading-[1.05] text-pearl">
            {t("home.compete.title")}
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-mist">
            Flex League, Team Leagues &amp; Tournaments are being tuned by the ILWIR arena team before public launch.
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-gold/20 pt-3 opacity-80">
            {[
              { key: "home.compete.flexLeague", icon: sportIcon("tennis") },
              { key: "home.compete.teamLeagues", icon: sportIcon("football") },
              { key: "home.compete.tournaments", icon: null },
            ].map(({ key, icon }) => (
              <div
                key={key}
                className="flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-gold/25 bg-card/55 px-1 py-2 text-center"
              >
                <span
                  aria-hidden
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-gold/30 bg-obsidian/70 text-[13px] leading-none"
                >
                  {icon ?? <Trophy className="h-3.5 w-3.5 text-gold" strokeWidth={2.2} />}
                </span>
                <span className="break-words text-center text-[10px] font-semibold leading-tight text-pearl/85 sm:text-[11px]">
                  {t(key)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <Link
      to="/compete"
      style={{ background: "var(--surface-card-emerald)" }}
      className="group relative mx-5 mt-3 block overflow-hidden rounded-3xl border border-emerald-core/40 shadow-[0_8px_32px_-8px_oklch(0.45_0.16_160_/_0.35)] transition-all hover:border-emerald-core/70 hover:shadow-[0_12px_40px_-8px_oklch(0.45_0.16_160_/_0.5)] hover:-translate-y-0.5 active:scale-[0.98]"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
        <div
          className="absolute -right-8 -top-8 h-32 w-32 rotate-12 rounded-full blur-3xl"
          style={{ background: "oklch(0.45 0.16 160 / 0.18)" }}
        />
      </div>

      <div className="relative p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            <Zap aria-hidden className="h-3 w-3" strokeWidth={2.6} /> {t("home.compete.label")}
          </p>
          {isLockedForPublic && isAdmin && (
            <span
              data-testid="home-compete-admin-preview-badge"
              className="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold/15 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-gold-ink"
            >
              <ShieldCheck className="h-3 w-3" aria-hidden />
              Admin Preview · Locked for Users
            </span>
          )}
        </div>

        {/*
          D11-F6 (Phase D): this used to be an <h3>, which made it the second
          heading on `/` — right after the hero <h1>, with no <h2> between
          them, so axe's heading-order flagged a skipped level. Every peer card
          on this feed is an <h2>; keep it that way.
        */}
        <h2 className="mt-1.5 font-display text-[22px] font-black leading-[1.05] text-pearl">
          {t("home.compete.title")}
        </h2>
        <p className="mt-1 text-[12px] text-mist/80 leading-relaxed">
          {t("home.compete.description")}
        </p>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {total > 0 && data!.liveCount > 0 && (
              <span className="rounded-full bg-emerald-glow/15 px-2.5 py-1 text-[11px] font-bold text-emerald-glow">
                {t("home.compete.live", { count: data!.liveCount })}
              </span>
            )}
            {total > 0 && data!.openCount > 0 && (
              <span className="rounded-full bg-gold/15 px-2.5 py-1 text-[11px] font-bold text-gold">
                {t("home.compete.open", { count: data!.openCount })}
              </span>
            )}
            {total === 0 && (
              <span className="text-[10px] uppercase tracking-wider text-mist">
                {t("home.compete.soon")}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx shadow-[0_4px_16px_-4px_oklch(0.45_0.16_160_/_0.5)] transition-transform group-hover:scale-105">
            {t("home.compete.enter")}
            <span aria-hidden>→</span>
          </span>
        </div>

        {/* P2-320: contained scroll strip (no-scrollbar, overflow-x-auto).
            Replaced rigid min-w-[120px] and single-line truncate with a
            responsive 3-column grid with shrink-0 icons so labels wrap cleanly without ellipsis truncation. */}
        <div className="no-scrollbar mt-4 grid grid-cols-3 gap-2 overflow-x-auto border-t border-emerald-core/15 pb-1 pt-3">
          {[
            // Gateway icons resolve through sportIcon() (FR-062). Tournaments
            // keeps a trophy, now as a Lucide SVG so it matches the chrome
            // rather than rendering as a platform-specific colour emoji.
            { key: "home.compete.flexLeague", icon: sportIcon("tennis") },
            { key: "home.compete.teamLeagues", icon: sportIcon("football") },
            { key: "home.compete.tournaments", icon: null },
          ].map(({ key, icon }) => (
            <div
              key={key}
              className="flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-emerald-core/20 bg-emerald-core/5 px-1 py-2 text-center min-h-[58px]"
            >
              <span
                aria-hidden
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-emerald-core/25 bg-onyx/70 text-[13px] leading-none"
              >
                {icon ?? <Trophy className="h-3.5 w-3.5 text-gold" strokeWidth={2.2} />}
              </span>
              <span className="text-[10px] sm:text-[11px] font-semibold text-pearl/80 leading-tight text-center break-words">
                {t(key)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Link>
  );
}
