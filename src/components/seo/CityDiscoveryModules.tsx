/**
 * Premium, SSR-rendered discovery modules for public city pages.
 * Lightweight, crawlable (no JS-gated content), prayer-aware copy.
 */
import { isServedSportCitySlug } from "@/lib/served-sport-city";
import { APP_BRAND } from "@/lib/routes";

interface Props {
  city: string;
  citySlug: string;
}

const BEGINNER_SPORTS: { name: string; slug: string }[] = [
  { name: "Badminton", slug: "badminton" },
  { name: "Futsal", slug: "futsal" },
  { name: "Pickleball", slug: "pickleball" },
  { name: "Padel", slug: "padel" },
  { name: "Running", slug: "running" },
];

const SOCIAL_SPORTS: { name: string; slug: string }[] = [
  { name: "Futsal", slug: "futsal" },
  { name: "Badminton", slug: "badminton" },
  { name: "Basketball", slug: "basketball" },
  { name: "Volleyball", slug: "volleyball" },
  { name: "Padel", slug: "padel" },
];

export function CityDiscoveryModules({ city, citySlug }: Props) {
  return (
    <section className="mt-12 grid gap-4 md:grid-cols-2">
      <Module
        eyebrow="Just starting out"
        title={`Beginner sports in ${city}`}
        body={`No experience needed. These are the easiest sports to pick up in ${city} — most sessions welcome first-timers.`}
      >
        {BEGINNER_SPORTS.filter((s) => isServedSportCitySlug(`${s.slug}-${citySlug}`)).map((s) => (
          <Chip key={s.slug} href={`/${s.slug}-${citySlug}`}>
            Beginner {s.name}
          </Chip>
        ))}
      </Module>

      <Module
        eyebrow="Friends, not tryouts"
        title={`Casual & social sports in ${city}`}
        body={`Low-pressure pickup games in ${city}. Show up, play, share teh tarik after.`}
      >
        {SOCIAL_SPORTS.filter((s) => isServedSportCitySlug(`${s.slug}-${citySlug}`)).map((s) => (
          <Chip key={s.slug} href={`/${s.slug}-${citySlug}`}>
            Social {s.name}
          </Chip>
        ))}
      </Module>

      <Module
        eyebrow="Built for sisters"
        title={`Women's sports in ${city}`}
        body={`Women-friendly sessions, women-only hours and female hosts across ${city}. Filter discover by gender for a safer pickup.`}
      >
        <Chip href="/blog/women-sports-malaysia">Women's sports guide</Chip>
        <Chip href={`/discover?city=${citySlug}&gender=women`}>Find women-only sessions</Chip>
        {isServedSportCitySlug(`badminton-${citySlug}`) && (
          <Chip href={`/badminton-${citySlug}`}>Women's Badminton</Chip>
        )}
        {isServedSportCitySlug(`padel-${citySlug}`) && (
          <Chip href={`/padel-${citySlug}`}>Women's Padel</Chip>
        )}
      </Module>

      <Module
        eyebrow="Bigger than a game"
        title="Sports community Malaysia"
        body={`${APP_BRAND} connects athletes, hosts and clubs across Malaysia — prayer-aware schedules, no group-chat chaos, real community.`}
      >
        <Chip href="/blog/sports-community-malaysia">Why ILWIR exists</Chip>
        <Chip href="/sports-malaysia">All sports in Malaysia</Chip>
        <Chip href="/blog/sports-near-me-malaysia">Sports near me</Chip>
        <Chip href="/blog">All guides</Chip>
      </Module>
    </section>
  );
}

function Module({
  eyebrow,
  title,
  body,
  children,
}: {
  eyebrow: string;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-gold/20 bg-card/40 p-5 backdrop-blur-md">
      <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">{eyebrow}</p>
      <h3 className="mt-2 font-display text-lg font-bold text-pearl">{title}</h3>
      <p className="mt-2 text-[13px] leading-relaxed text-mist">{body}</p>
      <ul className="mt-4 flex flex-wrap gap-2">{children}</ul>
    </article>
  );
}

function Chip({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <a
        href={href}
        className="inline-flex items-center rounded-full border border-gold/20 bg-background/30 px-3 py-1.5 text-[12px] text-pearl transition hover:border-gold/40"
      >
        {children}
      </a>
    </li>
  );
}
