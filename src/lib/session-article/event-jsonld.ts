/**
 * Spec 023 FR-023 — the SportsEvent JSON-LD a session story page carries.
 *
 * Pure: no I/O and no server imports, so the blog route can call it in its
 * head(). Every field is copied from the session row. A field the row does not
 * hold is omitted, never filled in with a placeholder. `aggregateRating` is
 * never emitted here; spec 022 FR-073 owns it.
 */
import { APP_BRAND, APP_ORIGIN } from "@/lib/routes";

export type SessionEventFacts = {
  /** Absolute article URL, e.g. https://ilwirsports.app/blog/<slug>. */
  url: string;
  name: string;
  sport: string | null;
  startAt: string | null;
  endAt: string | null;
  venueName: string | null;
  venueAddress: string | null;
  city: string | null;
  cancelled: boolean;
  /** Minor units (sen). Null or 0 means no paid fee is known. */
  feeCents: number | null;
  currency: string | null;
};

function isoOrNull(value: string | null): string | null {
  const text = value?.trim() ?? "";
  if (!text) return null;
  return Number.isFinite(Date.parse(text)) ? text : null;
}

function textOrNull(value: string | null): string | null {
  const text = value?.trim() ?? "";
  return text ? text : null;
}

function buildLocation(facts: SessionEventFacts): Record<string, unknown> | null {
  const name = textOrNull(facts.venueName);
  const streetAddress = textOrNull(facts.venueAddress);
  const addressLocality = textOrNull(facts.city);
  if (!name && !streetAddress && !addressLocality) return null;

  const place: Record<string, unknown> = { "@type": "Place" };
  if (name) place.name = name;
  if (streetAddress || addressLocality) {
    const address: Record<string, unknown> = { "@type": "PostalAddress" };
    if (streetAddress) address.streetAddress = streetAddress;
    if (addressLocality) address.addressLocality = addressLocality;
    place.address = address;
  }
  return place;
}

function buildOffer(facts: SessionEventFacts, url: string): Record<string, unknown> | null {
  // A paid fee only: no fee, a free session, or a currency other than MYR gets no offer.
  if (typeof facts.feeCents !== "number" || facts.feeCents <= 0) return null;
  if (facts.currency?.trim().toUpperCase() !== "MYR") return null;
  return {
    "@type": "Offer",
    price: facts.feeCents / 100,
    priceCurrency: "MYR",
    url,
  };
}

/** The SportsEvent node for one session article, or null when there is no valid start date. */
export function buildSessionEventJsonLd(facts: SessionEventFacts): Record<string, unknown> | null {
  const startDate = isoOrNull(facts.startAt);
  if (!startDate) return null;

  const node: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    "@id": `${facts.url}#event`,
    name: facts.name,
    startDate,
    eventStatus: facts.cancelled
      ? "https://schema.org/EventCancelled"
      : "https://schema.org/EventScheduled",
    url: facts.url,
    organizer: { "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN },
  };

  const sport = textOrNull(facts.sport);
  if (sport) node.sport = sport;
  const endDate = isoOrNull(facts.endAt);
  if (endDate) node.endDate = endDate;
  const location = buildLocation(facts);
  if (location) node.location = location;
  const offer = buildOffer(facts, facts.url);
  if (offer) node.offers = offer;

  return node;
}
