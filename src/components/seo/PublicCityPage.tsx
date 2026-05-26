/**
 * Premium public city page — /[sport]-[city].
 *
 * Crawl-friendly, SSR-rendered. Surfaces nearby sessions, public clubs,
 * tournaments, public hosts, and trending sports — all hyperlinked into
 * the broader internal-link graph (city ↔ club ↔ tournament ↔ profile
 * ↔ blog).
 */
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { APP_BRAND } from "@/lib/routes";
import { haversine } from "@/lib/geo";
import { formatDistance } from "@/lib/distance";
import { NearMeControl, useNearMe } from "@/components/seo/NearMeControl";
import { CityDiscoveryModules } from "@/components/seo/CityDiscoveryModules";
import { InternalLinkGraph, buildGraphHubs, type GraphItem } from "@/components/seo/InternalLinkGraph";
import type {
  PublicClubLite,
  PublicSessionLite,
  PublicTournamentLite,
  PublicProfileLite,
} from "@/lib/seo-public.functions";

interface Props {
  sport: string;
  city: string;
  sportSlug: string;
  citySlug: string;
  clubs: PublicClubLite[];
  sessions: PublicSessionLite[];
  tournaments: PublicTournamentLite[];
  profiles: PublicProfileLite[];
  trendingSports: { name: string; slug: string; count: number }[];
  faqs: { q: string; a: string }[];
}

function fmtPrice(cents: number, currency: string) {
  if (!cents) return "Free";
  return `${currency} ${(cents / 100).toFixed(0)}`;
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-MY", { weekday: "short", day: "numeric", month: "short" });
}

export function PublicCityPage(props: Props) {
  const { sport, city, sportSlug, citySlug, clubs, sessions, tournaments, profiles, trendingSports, faqs } = props;
  const hasData = clubs.length + sessions.length + tournaments.length + profiles.length > 0;

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-pearl">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 50% at 50% 8%, oklch(0.78 0.15 92 / 0.14), transparent 70%)," +
            "radial-gradient(60% 50% at 50% 92%, oklch(0.42 0.12 160 / 0.18), transparent 70%)",
        }}
      />
      <main className="relative z-10 mx-auto max-w-3xl px-6 pb-24 pt-14">
        <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">
          {sport.toUpperCase()} · {city.toUpperCase()}
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight md:text-5xl">
          {sport} in {city}.
        </h1>
        <p className="mt-4 max-w-xl text-sm text-mist md:text-base">
          Open {sport.toLowerCase()} sessions, founder-led clubs, tournaments and hosts across {city}. Built for the {city} player — prayer-aware, no group-chat chaos.
        </p>

        <div className="mt-7 flex flex-wrap gap-3">
          <a
            href="/discover"
            className="inline-flex items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-background transition hover:bg-gold/90"
          >
            Find a session
          </a>
          <a
            href="/host"
            className="inline-flex items-center justify-center rounded-2xl border border-gold/30 bg-card/40 px-5 py-3 text-sm font-semibold text-pearl transition hover:bg-card/60"
          >
            Host one
          </a>
        </div>

        {/* Upcoming sessions */}
        <Section title={`Upcoming ${sport.toLowerCase()} sessions in ${city}`}>
          {sessions.length === 0 ? (
            <EmptyHint cta={`Be the first to host ${sport.toLowerCase()} in ${city}.`} />
          ) : (
            <ul className="divide-y divide-gold/10 rounded-2xl border border-gold/20 bg-card/40 backdrop-blur-md">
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
                  {s.venue_name && (
                    <p className="mt-1 text-[12px] text-mist">{s.venue_name}{s.city ? ` · ${s.city}` : ""}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* Public clubs */}
        <Section title={`${sport} clubs in ${city}`}>
          {clubs.length === 0 ? (
            <EmptyHint cta={`No public ${sport.toLowerCase()} chapters in ${city} yet. Found one.`} />
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {clubs.map((c) => (
                <li key={c.slug}>
                  <Link
                    to="/club/$clubId"
                    params={{ clubId: c.slug }}
                    className="block rounded-2xl border border-gold/20 bg-card/40 p-4 backdrop-blur-md transition hover:border-gold/40"
                  >
                    <div className="flex items-center gap-3">
                      {c.logo_url ? (
                        <img src={c.logo_url} alt={c.name} className="h-10 w-10 rounded-xl border border-gold/20 object-cover" loading="lazy" />
                      ) : (
                        <div className="h-10 w-10 rounded-xl border border-gold/20 bg-background/40" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-pearl">{c.name}</p>
                        <p className="font-mono text-[11px] text-mist">{String(c.member_count).padStart(3, "0")} members{c.city ? ` · ${c.city}` : ""}</p>
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* Tournaments */}
        {tournaments.length > 0 && (
          <Section title={`Open tournaments in ${city}`}>
            <ul className="space-y-3">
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
                        <span className="shrink-0 text-[11px] uppercase tracking-wider text-gold">{fmtDate(t.starts_at)}</span>
                      )}
                    </div>
                    <p className="mt-1 text-[12px] text-mist">{t.format.replace(/_/g, " ")} · up to {t.max_teams} teams</p>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {/* Public hosts / athletes */}
        {profiles.length > 0 && (
          <Section title={`Hosts and athletes in ${city}`}>
            <ul className="flex flex-wrap gap-3">
              {profiles.map((p) => (
                <li key={p.username}>
                  <Link
                    to="/u/$handle"
                    params={{ handle: p.username }}
                    className="inline-flex items-center gap-2 rounded-full border border-gold/20 bg-card/40 px-3 py-1.5 text-[12px] text-pearl backdrop-blur-md transition hover:border-gold/40"
                  >
                    {p.avatar_url ? (
                      <img src={p.avatar_url} alt="" className="h-5 w-5 rounded-full object-cover" loading="lazy" />
                    ) : null}
                    <span className="font-medium">@{p.username}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {/* Trending sports */}
        {trendingSports.length > 0 && (
          <Section title={`Also trending in ${city}`}>
            <ul className="flex flex-wrap gap-2">
              {trendingSports.map((t) => (
                <li key={t.slug}>
                  <a
                    href={`/${t.slug}-${citySlug}`}
                    className="rounded-full border border-gold/20 bg-card/40 px-3 py-1.5 text-[12px] text-pearl backdrop-blur-md transition hover:border-gold/40"
                  >
                    {t.name} in {city}
                  </a>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {/* Related links — internal graph */}
        <Section title="Explore the network">
          <ul className="flex flex-wrap gap-2 text-[12px]">
            <RelatedLink href={`/${sportSlug}-malaysia`}>{sport} Malaysia</RelatedLink>
            <RelatedLink href="/sports-malaysia">All sports in Malaysia</RelatedLink>
            <RelatedLink href="/discover">Discover sessions</RelatedLink>
            <RelatedLink href="/blog">Sports guides</RelatedLink>
            <RelatedLink href="/tournaments">All tournaments</RelatedLink>
          </ul>
        </Section>

        {/* FAQ */}
        <Section title="Questions">
          <div className="space-y-3">
            {faqs.map((f) => (
              <details key={f.q} className="rounded-2xl border border-gold/20 bg-card/40 p-5 backdrop-blur-md">
                <summary className="cursor-pointer text-sm font-semibold text-pearl">{f.q}</summary>
                <p className="mt-2 text-[13px] leading-relaxed text-mist">{f.a}</p>
              </details>
            ))}
          </div>
        </Section>

        <section className="mt-14 rounded-3xl border border-gold/30 bg-card/40 p-6 text-center backdrop-blur-md">
          <h2 className="font-display text-2xl font-bold">
            {hasData ? `Play ${sport.toLowerCase()} in ${city} this week.` : `Be the founder of ${sport.toLowerCase()} in ${city}.`}
          </h2>
          <p className="mt-2 text-sm text-mist">Join {APP_BRAND} — premium, prayer-aware, no ego.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <a href="/discover" className="inline-flex items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-background transition hover:bg-gold/90">Find a session</a>
            <a href="/login" className="inline-flex items-center justify-center rounded-2xl border border-gold/30 bg-background/30 px-5 py-3 text-sm font-semibold text-pearl transition hover:bg-card/60">Create free account</a>
          </div>
        </section>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="font-display text-xl font-bold md:text-2xl">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function EmptyHint({ cta }: { cta: string }) {
  return (
    <div className="rounded-2xl border border-gold/20 bg-card/40 p-5 text-center text-[13px] text-mist backdrop-blur-md">
      {cta}{" "}
      <a href="/host" className="font-semibold text-gold underline-offset-4 hover:underline">Host →</a>
    </div>
  );
}

function RelatedLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <a
        href={href}
        className="inline-flex items-center rounded-full border border-gold/20 bg-card/40 px-3 py-1.5 text-pearl backdrop-blur-md transition hover:border-gold/40"
      >
        {children}
      </a>
    </li>
  );
}
