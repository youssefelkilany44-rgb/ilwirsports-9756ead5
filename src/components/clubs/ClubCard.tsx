/**
 * ClubCard — one club, rendered the same way everywhere it appears.
 *
 * "My clubs", "Explore" and "City hubs" used to be three different card
 * shapes reading three different subsets of the row, so the same club looked
 * like a different club depending on which rail you found it in. One card,
 * one contract: whatever the server projects, this renders.
 *
 * Purely presentational — no query, no router state beyond the link — so it
 * can be rendered in a test. The Clubs tab is behind auth and cannot be opened
 * in a verification pass, which makes that non-negotiable.
 */
import { Link } from "@tanstack/react-router";
import { Users, Crown, ChevronRight, CalendarClock, Sparkles } from "lucide-react";
import {
  clubActivity,
  clubLocationLabel,
  nextSessionLabel,
  type ClubCardData,
} from "@/lib/club-directory";

type Props = {
  club: ClubCardData;
  now: Date;
  /** Hubs are indexable landing pages, not joinable chapters — say so. */
  variant?: "chapter" | "hub";
  t: (key: string, values?: Record<string, string | number>) => string;
};

function NextSessionLine({
  club,
  now,
  t,
}: {
  club: ClubCardData;
  now: Date;
  t: Props["t"];
}) {
  const label = nextSessionLabel(club.next_session?.start_at ?? null, now);
  if (!label) return null;
  const when =
    label.kind === "today"
      ? t("clubs.when.today", { time: label.time })
      : label.kind === "tomorrow"
        ? t("clubs.when.tomorrow", { time: label.time })
        : t("clubs.when.date", { date: label.date, time: label.time });
  return (
    <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-glow">
      <CalendarClock className="h-3 w-3 shrink-0" strokeWidth={2.2} />
      <span className="truncate">{t("clubs.nextSession", { when })}</span>
    </p>
  );
}

export function ClubCard({ club, now, variant = "chapter", t }: Props) {
  const location = clubLocationLabel(club);
  const activity = clubActivity(club, now);
  const isHub = variant === "hub";

  return (
    <Link
      to="/clubs/$clubId"
      params={{ clubId: club.id }}
      className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-card/80"
    >
      <div className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-gold/25 bg-onyx">
        {club.logo_url ? (
          <img src={club.logo_url} alt="" className="h-full w-full object-cover" />
        ) : isHub ? (
          <Users className="h-4 w-4 text-mist" />
        ) : (
          <Crown className="h-4 w-4 text-gold/70" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate font-display text-[15px] font-semibold text-pearl">{club.name}</p>
          {club.featured ? (
            <Sparkles className="h-3 w-3 shrink-0 text-gold" strokeWidth={2.4} aria-hidden />
          ) : null}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {club.sport?.name ? (
            <span className="rounded-full border border-gold/25 bg-gold/5 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-gold">
              {club.sport.name}
            </span>
          ) : null}
          {club.role ? (
            <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-gold">
              {club.role}
            </span>
          ) : null}
          {club.current_division ? (
            <span className="rounded-full border border-emerald-glow/35 bg-emerald-glow/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
              {club.current_division}
            </span>
          ) : null}
          {!isHub && activity === "recruiting" ? (
            <span className="rounded-full border border-emerald-glow/35 bg-emerald-glow/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
              {t("clubs.recruiting")}
            </span>
          ) : null}
          {isHub ? (
            <span className="rounded-full border border-mist/25 bg-card px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-mist">
              {t("clubs.hubBadge")}
            </span>
          ) : null}
        </div>

        <p className="mt-1 truncate font-mono text-[10px] uppercase tracking-[0.2em] text-mist">
          <span className="text-gold/80">
            {t("clubs.count.members", { count: club.member_count ?? 0 })}
          </span>
          {location ? (
            <>
              <span className="mx-1.5 text-mist/40">·</span>
              {location}
            </>
          ) : null}
          {typeof club.reliability_pct === "number" ? (
            <>
              <span className="mx-1.5 text-mist/40">·</span>
              {t("clubs.reliability", { percent: club.reliability_pct })}
            </>
          ) : null}
        </p>

        <NextSessionLine club={club} now={now} t={t} />
      </div>

      <ChevronRight
        className="h-4 w-4 shrink-0 text-mist/50 transition-colors group-hover:text-gold"
        strokeWidth={2}
      />
    </Link>
  );
}
