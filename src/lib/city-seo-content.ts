import { buildSeoLandingHead } from "@/lib/seo-landing-meta";
import { cityPageForPath } from "@/content/city-pages";
import { hasCityEditorialBody } from "@/lib/city-editorial-gate";

export {
  CITY_EDITORIAL_MIN_WORDS,
  stripMarkupWordCount,
  cityEditorialWordCount,
} from "@/lib/city-editorial-gate";

export interface CitySessionSummary {
  count: number;
  priceRanges: Array<{
    currency: string;
    count: number;
    minFeeCents: number;
    maxFeeCents: number;
  }>;
}

export interface CitySeoContentLike {
  summary?: CitySessionSummary;
  sessions?: unknown[];
  clubs?: unknown[];
  tournaments?: unknown[];
  profiles?: unknown[];
}

function formatFee(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-MY", {
      style: "currency",
      currency,
      currencyDisplay: "code",
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

export function buildCitySeoFaqs(sport: string, city: string, summary: CitySessionSummary) {
  if (summary.count === 0) return [];

  const noun = sport.toLowerCase();
  const faqs = [
    {
      q: `How many upcoming public ${noun} sessions are listed in ${city}?`,
      a: `${summary.count} upcoming public ${noun} session${summary.count === 1 ? " is" : "s are"} currently listed in ${city}.`,
    },
  ];

  if (summary.priceRanges.length > 0) {
    const ranges = summary.priceRanges
      .map((range) => {
        const min = formatFee(range.minFeeCents, range.currency);
        const max = formatFee(range.maxFeeCents, range.currency);
        return min === max ? min : `${min}–${max}`;
      })
      .join("; ");
    faqs.push({
      q: `What fees are currently listed for ${noun} sessions in ${city}?`,
      a: `The current listed session fees range from ${ranges}. Check each session for its exact fee.`,
    });
  }

  return faqs;
}

/**
 * `path` is optional: only callers that know the exact un-prefixed page path
 * pass it. A path passes on editorial alone only when its entry's
 * markdown-stripped body reaches CITY_EDITORIAL_MIN_WORDS; the entry merely
 * existing, or a stub body, does not pass.
 */
export function hasCitySeoContent(data?: CitySeoContentLike | null, path?: string | null) {
  if (hasCityEditorialBody(path)) return true;
  return Boolean(
    data &&
    ((data.summary?.count ?? 0) > 0 ||
      (data.sessions?.length ?? 0) > 0 ||
      (data.clubs?.length ?? 0) > 0 ||
      (data.tournaments?.length ?? 0) > 0 ||
      (data.profiles?.length ?? 0) > 0),
  );
}

/**
 * R226: description must follow the actual, public sessions aggregate.
 * Other public clubs/profiles can make a city page indexable while there
 * are ZERO upcoming sessions; never advertise invented fees or courts.
 * If the server degrades to an empty shell, "shown" remains truthful.
 */
export function describePublicCitySessions(
  sport: string,
  city: string,
  summary?: CitySessionSummary | null,
): string {
  const rawCount = summary?.count;
  const count =
    typeof rawCount === "number" && Number.isSafeInteger(rawCount) && rawCount > 0 ? rawCount : 0;
  const noun = sport.toLowerCase();
  if (count === 0) {
    return `No upcoming public ${noun} sessions are shown in ${city} right now. Browse ILWIR SPORTS guides or host a game.`;
  }
  const plural = count === 1 ? "session is" : "sessions are";
  const feeNote = (summary?.priceRanges?.length ?? 0) > 0 ? "listed fees" : "joining details";
  return `${count} upcoming public ${noun} ${plural} listed in ${city}. Check each game's date, venue and ${feeNote} before joining.`;
}

export function noindexEmptyCityPage<T extends { meta?: unknown[]; links?: { rel: string }[] }>(
  head: T,
  hasContent: boolean,
): T {
  if (hasContent) return head;
  return {
    ...head,
    meta: [...(head.meta ?? []), { name: "robots", content: "noindex, follow" }],
    // A noindex page must not advertise hreflang alternates: search engines
    // ignore them, and every alternate is a crawl of another thin twin.
    links: head.links?.filter((l) => l.rel !== "alternate"),
  } as T;
}

export function buildDataDrivenCityLandingHead(input: {
  path: string;
  title: string;
  sport: string;
  city: string;
  data?: CitySeoContentLike | null;
}) {
  const head = buildSeoLandingHead({
    path: input.path,
    title: input.title,
    // An editorial entry describes the page itself; the session-derived
    // sentence stays for every path without one.
    description:
      cityPageForPath(input.path)?.meta_description ??
      describePublicCitySessions(input.sport, input.city, input.data?.summary),
    sport: input.sport,
    region: input.city,
    faqs: buildCitySeoFaqs(
      input.sport,
      input.city,
      input.data?.summary ?? { count: 0, priceRanges: [] },
    ),
  });
  return noindexEmptyCityPage(head, hasCitySeoContent(input.data, input.path));
}
