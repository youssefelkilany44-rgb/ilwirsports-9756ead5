import type { PublicSessionLite } from "@/lib/seo-public.functions";
import type { CityEditorialLink } from "@/lib/city-editorial-links";
import type { CitySessionSummary } from "@/lib/city-seo-content";
import { buildCitySeoFaqs } from "@/lib/city-seo-content";
import { SportLanding } from "@/components/seo/SportLanding";

interface LiveSportCityLandingProps {
  sport: string;
  city: string;
  eyebrow: string;
  title: string;
  summary: CitySessionSummary;
  sessions: PublicSessionLite[];
  editorialGuides?: CityEditorialLink[];
}

export function LiveSportCityLanding({
  sport,
  city,
  eyebrow,
  title,
  summary,
  sessions,
  editorialGuides = [],
}: LiveSportCityLandingProps) {
  return (
    <SportLanding
      sport={sport}
      region={city}
      hero={{
        eyebrow,
        title,
        subtitle:
          summary.count > 0
            ? `${summary.count} upcoming public ${sport.toLowerCase()} session${summary.count === 1 ? " is" : "s are"} currently listed in ${city}.`
            : `No upcoming public ${sport.toLowerCase()} sessions are currently listed in ${city}.`,
      }}
      highlights={[]}
      cities={[]}
      faqs={buildCitySeoFaqs(sport, city, summary)}
      cityData={{ summary, sessions }}
      editorialGuides={editorialGuides}
    />
  );
}
