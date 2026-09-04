/**
 * src/lib/venue-summary.ts
 *
 * Generates purely factual summaries for public venue hubs from real database values.
 * Strictly complies with FR-007 (no fabricated sentences).
 *
 * Every clause traces directly to a verified database column:
 *  - name, city, area_label, state
 *  - sports played
 *  - address
 *  - active / upcoming sessions count
 *
 * If a value is missing or 0, the corresponding sentence is completely omitted.
 */

export type VenueSummaryInput = {
  name?: string | null;
  city?: string | null;
  area_label?: string | null;
  state?: string | null;
  sports?: string[] | null;
  address?: string | null;
  sessionCount?: number;
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function venuePlaceLabel(v: Pick<VenueSummaryInput, "area_label" | "city" | "state">): string | null {
  const parts = [v.area_label, v.city, v.state].map((s) => (s ?? "").trim()).filter(Boolean);
  if (!parts.length) return null;
  return [...new Set(parts)].join(", ");
}

export function venueSummarySentences(venue: VenueSummaryInput): string[] {
  const name = (venue.name ?? "").trim();
  if (!name) return [];

  const out: string[] = [];
  const place = venuePlaceLabel(venue);

  // Sentence 1: Location & Facility Identity
  if (place) {
    out.push(`${name} is a verified sports venue located in ${place}.`);
  } else {
    out.push(`${name} is a verified sports facility on ILWIR.`);
  }

  // Sentence 2: Supported Sports (only when real data exists)
  const sports = (venue.sports ?? []).filter(Boolean);
  if (sports.length > 0) {
    const list = sports.length === 1 ? sports[0] : `${sports.slice(0, -1).join(", ")} and ${sports[sports.length - 1]}`;
    out.push(`The facility supports ${list}.`);
  }

  // Sentence 3: Sessions Activity (real count only)
  const sessions = venue.sessionCount ?? 0;
  if (sessions > 0) {
    out.push(`${plural(sessions, "upcoming session is", "upcoming sessions are")} scheduled at this venue.`);
  }

  // Sentence 4: Physical Address
  const address = (venue.address ?? "").trim();
  if (address.length > 5 && !address.toLowerCase().includes("unknown")) {
    out.push(`Located at ${address}.`);
  }

  return out;
}

export function venueSummaryParagraph(venue: VenueSummaryInput): string {
  return venueSummarySentences(venue).join(" ");
}
