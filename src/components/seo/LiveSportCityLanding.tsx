import type { PublicSessionLite } from "@/lib/seo-public.functions";
import type { CityEditorialLink } from "@/lib/city-editorial-links";
import type { CitySessionSummary } from "@/lib/city-seo-content";
import { buildCitySeoFaqs } from "@/lib/city-seo-content";
import { SportLanding } from "@/components/seo/SportLanding";
import { cityPageForPath } from "@/content/city-pages";
import { renderMd } from "@/lib/article-markdown";
import { staticGuidesForSport } from "@/lib/static-guides";

interface LiveSportCityLandingProps {
  sport: string;
  city: string;
  eyebrow: string;
  title: string;
  summary: CitySessionSummary;
  sessions: PublicSessionLite[];
  editorialGuides?: CityEditorialLink[];
  /** The page's own un-prefixed path; selects its editorial body when one exists. */
  path?: string;
}

export function LiveSportCityLanding({
  sport,
  city,
  eyebrow,
  title,
  summary,
  sessions,
  editorialGuides = [],
  path,
}: LiveSportCityLandingProps) {
  const editorial = cityPageForPath(path);
  // R192: the hand-written /blog guides are static routes, so the DB-backed editorial
  // ladder never reaches them. Without this the venue-answer guides are reachable only
  // from the blog index; the hub is the page that should be linking them.
  const staticGuides = staticGuidesForSport(sport, 4);
  const guides = [
    ...editorialGuides,
    ...staticGuides.filter((g) => !editorialGuides.some((e) => e.slug === g.slug)),
  ];
  const sessionSubtitle =
    summary.count > 0
      ? `${summary.count} upcoming public ${sport.toLowerCase()} session${summary.count === 1 ? " is" : "s are"} currently listed in ${city}.`
      : `No upcoming public ${sport.toLowerCase()} sessions are currently listed in ${city}.`;
  return (
    <SportLanding
      sport={sport}
      region={city}
      hero={{
        eyebrow,
        title: editorial?.h1 ?? title,
        subtitle: editorial?.direct_answer ?? sessionSubtitle,
      }}
      highlights={[]}
      cities={[]}
      faqs={[...(editorial?.faqs ?? []), ...buildCitySeoFaqs(sport, city, summary)]}
      {...(editorial ? { editorialBodyHtml: renderMd(editorial.body_md) } : {})}
      cityData={{ summary, sessions }}
      editorialGuides={guides}
    />
  );
}
