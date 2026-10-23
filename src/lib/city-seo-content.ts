import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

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

export function hasCitySeoContent(data?: CitySeoContentLike | null) {
  return Boolean(
    data &&
      ((data.summary?.count ?? 0) > 0 ||
        (data.sessions?.length ?? 0) > 0 ||
        (data.clubs?.length ?? 0) > 0 ||
        (data.tournaments?.length ?? 0) > 0 ||
        (data.profiles?.length ?? 0) > 0),
  );
}

export function noindexEmptyCityPage<T extends { meta?: unknown[] }>(head: T, hasContent: boolean): T {
  if (hasContent) return head;
  return {
    ...head,
    meta: [...(head.meta ?? []), { name: "robots", content: "noindex, follow" }],
  } as T;
}

export function buildDataDrivenCityLandingHead(input: {
  path: string;
  title: string;
  description: string;
  sport: string;
  city: string;
  data?: CitySeoContentLike | null;
}) {
  const head = buildSeoLandingHead({
    path: input.path,
    title: input.title,
    description: input.description,
    sport: input.sport,
    region: input.city,
    faqs: buildCitySeoFaqs(input.sport, input.city, input.data?.summary ?? { count: 0, priceRanges: [] }),
  });
  return noindexEmptyCityPage(head, hasCitySeoContent(input.data));
}
