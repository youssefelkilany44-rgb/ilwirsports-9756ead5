/**
 * Premium public tournament page — /tournament/$id.
 *
 * Renders SportsEvent-shaped data with safe public fields only.
 */
import { Link } from "@tanstack/react-router";
import { APP_BRAND } from "@/lib/routes";
import { InternalLinkGraph, buildGraphHubs } from "@/components/seo/InternalLinkGraph";

interface Props {
  tournament: {
    id: string;
    name: string;
    description: string | null;
    banner_url: string | null;
    starts_at: string | null;
    ends_at: string | null;
    registration_closes_at: string | null;
    fee_cents: number | null;
    format: string;
    status: string;
    max_teams: number;
    city: string | null;
  };
  club: { slug: string; name: string; logo_url: string | null; city: string | null } | null;
}

function fmtDate(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-MY", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function PublicTournamentPage({ tournament: t, club }: Props) {
  const fee =
    t.fee_cents && t.fee_cents > 0 ? `MYR ${(t.fee_cents / 100).toFixed(0)}` : "Free entry";
  const citySlug = t.city ? t.city.toLowerCase().replace(/\s+/g, "-") : null;

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-pearl">
      {/* Shared tournament links land here cold — without this bar there is no
          way back into the app.
          A real <Link>, not <BackButton>: this page is crawlable and
          BackButton renders a <button>, which crawlers cannot follow.
          Matches the pattern already used by BlogPost. */}
      <div className="sticky top-0 z-20 border-b border-border/30 bg-background/90 px-4 py-3 backdrop-blur-md">
        <Link
          to="/tournaments"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.22em] text-gold hover:text-gold/80"
        >
          ← Tournaments
        </Link>
      </div>
      {t.banner_url ? (
        <div className="relative h-56 w-full overflow-hidden md:h-72">
          <img src={t.banner_url} alt={`${t.name} banner`} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/60 to-background" />
        </div>
      ) : (
        <div className="h-32" aria-hidden />
      )}

      <main className="relative z-10 mx-auto -mt-24 max-w-3xl px-6 pb-24 md:-mt-32">
        <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">
          TOURNAMENT · {t.status.toUpperCase()}
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold leading-tight md:text-4xl">{t.name}</h1>
        <p className="mt-2 font-mono text-[11px] uppercase tracking-wider text-mist">
          {t.format.replace(/_/g, " ")} · up to {t.max_teams} teams
          {t.city ? ` · ${t.city}` : ""}
        </p>

        {t.description && (
          <p className="mt-6 text-sm leading-relaxed text-mist md:text-base">{t.description}</p>
        )}

        <dl className="mt-7 grid gap-3 rounded-2xl border border-gold/20 bg-card/40 p-5 backdrop-blur-md sm:grid-cols-2">
          <Detail label="Starts" value={fmtDate(t.starts_at) ?? "TBA"} />
          <Detail label="Ends" value={fmtDate(t.ends_at) ?? "TBA"} />
          <Detail label="Registration closes" value={fmtDate(t.registration_closes_at) ?? "Open"} />
          <Detail label="Entry fee" value={fee} />
        </dl>

        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            to="/tournaments/$tournamentId"
            params={{ tournamentId: t.id }}
            className="inline-flex items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-background transition hover:bg-gold/90"
          >
            Register team
          </Link>
          <a
            href="/discover"
            className="inline-flex items-center justify-center rounded-2xl border border-gold/30 bg-card/40 px-5 py-3 text-sm font-semibold text-pearl transition hover:bg-card/60"
          >
            Explore sessions
          </a>
        </div>

        {club && (
          <section className="mt-12">
            <h2 className="font-display text-xl font-bold md:text-2xl">Hosted by</h2>
            <Link
              to="/club/$clubId"
              params={{ clubId: club.slug }}
              className="mt-5 flex items-center gap-3 rounded-2xl border border-gold/20 bg-card/40 p-4 backdrop-blur-md transition hover:border-gold/40"
            >
              {club.logo_url ? (
                <img
                  src={club.logo_url}
                  alt={club.name}
                  className="h-12 w-12 rounded-xl border border-gold/20 object-cover"
                />
              ) : (
                <div className="h-12 w-12 rounded-xl border border-gold/20 bg-background/40" />
              )}
              <div>
                <p className="text-sm font-semibold text-pearl">{club.name}</p>
                {club.city && <p className="font-mono text-[11px] text-mist">{club.city}</p>}
              </div>
            </Link>
          </section>
        )}

        <InternalLinkGraph
          title="Discover more"
          clubs={
            club
              ? [{ href: `/club/${club.slug}`, label: club.name, meta: club.city ?? undefined }]
              : []
          }
          hubs={buildGraphHubs([
            ...(citySlug ? [{ label: `Sports in ${t.city}`, href: `/sports-malaysia` }] : []),
            { label: "All tournaments", href: "/tournaments" },
            { label: "Sports Malaysia", href: "/sports-malaysia" },
          ])}
        />

        <section className="mt-14 rounded-3xl border border-gold/30 bg-card/40 p-6 text-center backdrop-blur-md">
          <h2 className="font-display text-2xl font-bold">Compete on {APP_BRAND}.</h2>
          <p className="mt-2 text-sm text-mist">
            Brackets, standings, live scores. Premium, prayer-aware, no ego.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <a
              href="/login"
              className="inline-flex items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-background transition hover:bg-gold/90"
            >
              Create free account
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">{label}</dt>
      <dd className="mt-1 text-sm text-pearl">{value}</dd>
    </div>
  );
}
