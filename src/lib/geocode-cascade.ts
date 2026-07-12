/**
 * Pure helpers for the "Did you mean" geocode cascade used by the
 * Venue picker. Extracted so we can unit-test the query shapes
 * independent of network/UI.
 */

export type CascadeInput = {
  name: string;
  hint?: string | null;
  city?: string | null;
  country?: string | null;
};

/** Strip parens / brackets and collapse whitespace. */
export function stripPunctuation(s: string | null | undefined): string {
  return (s ?? "")
    .replace(/[()\[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Build the ordered, de-duplicated list of geocoder queries to try for
 * an AI venue suggestion, from most-specific to most-generic.
 */
export function buildGeocodeCascadeAttempts(input: CascadeInput): string[] {
  const name = stripPunctuation(input.name);
  const hint = stripPunctuation(input.hint);
  const city = (input.city ?? "").trim();
  const country = (input.country ?? "").trim();

  const raw = [
    [name, hint, city, country].filter(Boolean).join(", "),
    [name, city, country].filter(Boolean).join(", "),
    [name, hint, country].filter(Boolean).join(", "),
    [name, country].filter(Boolean).join(", "),
    hint && [hint, city, country].filter(Boolean).join(", "),
    name,
  ];

  return raw.filter((q, i, arr): q is string => !!q && arr.indexOf(q) === i);
}
