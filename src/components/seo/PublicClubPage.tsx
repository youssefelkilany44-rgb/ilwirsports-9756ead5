/**
 * Premium public club page — /club/$slug.
 *
 * Surfaces only safe public columns (name, sport, city, banner, logo,
 * description, public roster count, public events). Never exposes
 * emails, phone, private member lists.
 */
import { isServedSportCitySlug } from "@/lib/served-sport-city";
import { Link } from "@tanstack/react-router";
import { APP_BRAND } from "@/lib/routes";
import type { PublicSessionLite, PublicTournamentLite } from "@/lib/seo-public.functions";
import { InternalLinkGraph, buildGraphHubs } from "@/components/seo/InternalLinkGraph";
import { RelatedContent } from "@/components/seo/RelatedContent";
import { UpdatedBadge } from "@/components/seo/UpdatedBadge";
import { ClubCrest } from "@/components/clubs/ClubCrest";
import { clubBannerGradient } from "@/lib/club-crest";
import { clubSummaryParagraph } from "@/lib/club-summary";
import { publicClubCopy } from "@/lib/public-club-copy";

/**
 * T169: 13 sport cards exist in public/og/cards.
 * Clubs with sports outside this set must immediately fall back to default.png
 * to prevent broken image icons and 404 network errors.
 */
export const KNOWN_SPORT_CARDS = new Set([
  "badminton",
  "basketball",
  "cycling",
  "football",
  "futsal",
  "golf",
  "padel",
  "pickleball",
  "running",
  "squash",
  "swimming",
  "tennis",
  "volleyball",
]);

export function getSportCardSrc(sportSlug?: string | null): string {
  if (!sportSlug) return "/og/cards/default.png";
  const normalized = sportSlug.toLowerCase().trim();
  if (KNOWN_SPORT_CARDS.has(normalized)) {
    return `/og/cards/${normalized}.png`;
  }
  return "/og/cards/default.png";
}

interface Props {
  club: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    logo_url: string | null;
    banner_url: string | null;
    city: string | null;
    region: string | null;
    member_count: number;
    tags: string[];
    sport: string | null;
    is_recruiting: boolean;
    listing_kind?: string | null;
    join_policy?: string | null;
  };
  sessions: PublicSessionLite[];
  tournaments: PublicTournamentLite[];
  competingIn?: Array<{
    league_id: string;
    league_name: string;
    season_id: string;
    season_name: string;
    team_id: string;
    team_name: string;
    position: number | null;
    played: number;
    points: number;
  }>;
}

function fmtPrice(cents: number, currency: string) {
  if (!cents) return "Free";
  return `${currency} ${(cents / 100).toFixed(0)}`;
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-MY", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function PublicClubPage({ club, sessions, tournaments, competingIn = [] }: Props) {
  const cityLabel = club.city ?? club.region ?? null;
  const sportSlug = club.sport ? club.sport.toLowerCase().replace(/\s+/g, "-") : null;
  const citySlug = cityLabel ? cityLabel.toLowerCase().replace(/\s+/g, "-") : null;
  const access = publicClubCopy(club);

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-pearl">
      {/* Shared club links land here cold — without this bar there is no way
          back into the app.
          A real <Link>, not <BackButton>: this page is crawlable and
          BackButton renders a <button>, which crawlers cannot follow.
          Matches the pattern already used by BlogPost. */}
      <div className="sticky top-0 z-20 border-b border-border/30 bg-background/90 px-4 py-3 backdrop-blur-md">
        <Link
          to="/clubs"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.22em] text-gold hover:text-gold/80"
        >
          ← Clubs
        </Link>
      </div>
      {club.banner_url ? (
        <div className="relative h-56 w-full overflow-hidden md:h-72">
          <img
            src={club.banner_url}
            alt={`${club.name} banner`}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/60 to-background" />
        </div>
      ) : (
        <div
          className="relative h-56 w-full overflow-hidden md:h-72 bg-card"
          style={{ background: clubBannerGradient(club) }}
        >
          <img
            src={getSportCardSrc(sportSlug)}
            alt={`${club.name} cover`}
            onError={(e) => {
              const target = e.currentTarget;
              if (!target.src.endsWith("/og/cards/default.png")) {
                target.src = "/og/cards/default.png";
              }
            }}
            className="h-full w-full object-cover opacity-60 mix-blend-overlay"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/60 to-background" />
        </div>
      )}

      <main className="relative z-10 mx-auto -mt-24 max-w-3xl px-6 pb-24 md:-mt-32">
        <div className="flex items-end gap-4">
          {club.logo_url ? (
            <img
              src={club.logo_url}
              alt={`${club.name} crest`}
              className="h-20 w-20 rounded-2xl border border-gold/40 bg-background object-cover shadow-xl md:h-24 md:w-24"
            />
          ) : (
            <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-gold/40 bg-background shadow-xl md:h-24 md:w-24">
              <ClubCrest club={club} size={96} />
            </div>
          )}
          <div className="min-w-0 pb-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">
              {club.sport ? `${club.sport} · ` : ""}CLUB
            </p>
            <h1 className="mt-1 truncate font-display text-3xl font-bold leading-tight md:text-4xl">
              {club.name}
            </h1>
            <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-mist">
              {String(club.member_count).padStart(3, "0")} members
              {cityLabel ? ` · ${cityLabel}` : ""}
              {club.is_recruiting ? " · recruiting" : ""}
            </p>
          </div>
        </div>

        {/* A public hub with no description shipped a page whose entire body was
            a name and a member count -- thin content on the one surface that
            exists to be indexed and quoted. The fallback states only facts
            already on this page; it never invents history the club does not
            have. */}
        {club.description ? (
          <p className="mt-6 text-sm leading-relaxed text-mist md:text-base">{club.description}</p>
        ) : (
          <p className="mt-6 text-sm leading-relaxed text-mist md:text-base">
            {clubSummaryParagraph({
              name: club.name,
              sport: club.sport,
              city: club.city,
              region: club.region,
              member_count: club.member_count,
              is_recruiting: club.is_recruiting,
              sessionCount: sessions.length,
              tournamentCount: tournaments.length,
            })}
          </p>
        )}

        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            to="/clubs/$clubId"
            params={{ clubId: club.slug }}
            className="inline-flex items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-background transition hover:bg-gold/90"
          >
            {access.action}
          </Link>
          <a
            href="/discover"
            className="inline-flex items-center justify-center rounded-2xl border border-gold/30 bg-card/40 px-5 py-3 text-sm font-semibold text-pearl transition hover:bg-card/60"
          >
            See live sessions
          </a>
        </div>

        {club.tags?.length > 0 && (
          <ul className="mt-6 flex flex-wrap gap-2">
            {club.tags.map((t) => (
              <li
                key={t}
                className="rounded-full border border-gold/20 bg-card/40 px-3 py-1 text-[11px] text-mist backdrop-blur-md"
              >
                {t}
              </li>
            ))}
          </ul>
        )}

        {/* Upcoming sessions */}
        <section className="mt-12">
          <h2 className="font-display text-xl font-bold md:text-2xl">Upcoming sessions</h2>
          {sessions.length === 0 ? (
            <p className="mt-4 text-sm text-mist">No public sessions on the schedule right now.</p>
          ) : (
            <ul className="mt-5 divide-y divide-gold/10 rounded-2xl border border-gold/20 bg-card/40 backdrop-blur-md">
              {sessions.map((s) => (
                <li key={s.id} className="p-4">
                  <a
                    href={s.slug ? `/session/${s.slug}` : `/sessions/${s.id}`}
                    className="flex items-baseline justify-between gap-3 text-sm"
                  >
                    <span className="truncate font-medium text-pearl">{s.title}</span>
                    <span className="shrink-0 text-[11px] uppercase tracking-wider text-gold">
                      {fmtDate(s.start_at)} · {fmtPrice(s.fee_cents, s.currency)}
                    </span>
                  </a>
                  {s.venue_name && <p className="mt-1 text-[12px] text-mist">{s.venue_name}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Tournaments */}
        {tournaments.length > 0 && (
          <section className="mt-12">
            <h2 className="font-display text-xl font-bold md:text-2xl">Tournaments</h2>
            <ul className="mt-5 space-y-3">
              {tournaments.map((t) => (
                <li key={t.id}>
                  <Link
                    to="/tournament/$id"
                    params={{ id: t.id }}
                    className="block rounded-2xl border border-gold/20 bg-card/40 p-4 backdrop-blur-md transition hover:border-gold/40"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-semibold text-pearl">{t.name}</span>
                      {t.starts_at && (
                        <span className="shrink-0 text-[11px] uppercase tracking-wider text-gold">
                          {fmtDate(t.starts_at)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[12px] text-mist">
                      {t.format.replace(/_/g, " ")} · up to {t.max_teams} teams
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Competing in — real Team League entries with their live table
            position. Rendered only from the server-provided competingIn list;
            an empty list renders nothing rather than a stub, and a team with
            no standings yet says "season starting" instead of a fake rank. */}
        {competingIn.length > 0 && (
          <section className="mt-12">
            <h2 className="font-display text-xl font-bold md:text-2xl">Competing in</h2>
            <ul className="mt-5 space-y-3">
              {competingIn.map((c) => (
                <li key={`${c.season_id}-${c.team_id}`}>
                  <Link
                    to="/leagues/$leagueId"
                    params={{ leagueId: c.league_id || c.season_id }}
                    className="block rounded-2xl border border-emerald-core/25 bg-card/40 p-4 backdrop-blur-md transition hover:border-emerald-core/50"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-semibold text-pearl">
                        {c.league_name || "Team League"}
                      </span>
                      <span className="shrink-0 text-[11px] uppercase tracking-wider text-emerald-glow">
                        {c.position != null
                          ? `${c.position}${c.position === 1 ? "st" : c.position === 2 ? "nd" : c.position === 3 ? "rd" : "th"} · ${c.points} pts`
                          : "season starting"}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-mist">
                      {c.team_name}
                      {c.season_name ? ` · ${c.season_name}` : ""}
                      {c.played > 0 ? ` · ${c.played} played` : ""}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Related links — internal graph (D08: deduplicated from root footer) */}
        <InternalLinkGraph
          title="Connected on ILWIR"
          sessions={sessions.slice(0, 5).map((s) => ({
            href: s.slug ? `/session/${s.slug}` : `/sessions/${s.id}`,
            label: s.title,
            meta: fmtDate(s.start_at),
          }))}
          tournaments={tournaments.slice(0, 5).map((t) => ({
            href: `/tournament/${t.id}`,
            label: t.name,
            meta: t.starts_at ? fmtDate(t.starts_at) : undefined,
          }))}
          hubs={buildGraphHubs([
            ...(sportSlug && citySlug && isServedSportCitySlug(`${sportSlug}-${citySlug}`)
              ? [{ label: `${club.sport} in ${cityLabel}`, href: `/${sportSlug}-${citySlug}` }]
              : []),
            ...(sportSlug && isServedSportCitySlug(`${sportSlug}-malaysia`)
              ? [{ label: `${club.sport} Malaysia`, href: `/${sportSlug}-malaysia` }]
              : []),
            { label: "All sports in Malaysia", href: "/sports-malaysia" },
          ])}
        />

        <RelatedContent type="club" id={club.slug} title="More on ILWIR" />

        {"updated_at" in club && (club as { updated_at?: string }).updated_at && (
          <div className="mt-6 text-center">
            <UpdatedBadge date={(club as { updated_at?: string }).updated_at!} />
          </div>
        )}

        <section className="mt-14 rounded-3xl border border-gold/30 bg-card/40 p-6 text-center backdrop-blur-md">
          <h2 className="font-display text-2xl font-bold">
            {access.headline}: {club.name} on {APP_BRAND}
          </h2>
          <p className="mt-2 text-sm text-mist">
            {access.description}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              to="/clubs/$clubId"
              // Same param shape as the CTA at the top of the page. These two
              // used to disagree — slug up here, UUID down there — against a
              // loader that only accepted UUIDs.
              params={{ clubId: club.slug }}
              className="inline-flex items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-background transition hover:bg-gold/90"
            >
              {access.action}
            </Link>
            <a
              href="/login"
              className="inline-flex items-center justify-center rounded-2xl border border-gold/30 bg-background/30 px-5 py-3 text-sm font-semibold text-pearl transition hover:bg-card/60"
            >
              Create free account
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
