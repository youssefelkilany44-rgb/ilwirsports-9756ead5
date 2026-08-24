/**
 * Sponsor tier presentation.
 *
 * `sponsors.tier` is a free-form text column (see migration 20260510100008) — no
 * enum, no constraint, and until now nothing in the UI read it even though the
 * club detail query already projects it. This maps whatever the admin typed onto
 * the canonical ILWIR identity palette, case- and whitespace-insensitive, with a
 * neutral fallback so an unrecognised tier still renders a clean pill instead of
 * a broken one.
 */

export type SponsorTierKey = "gold" | "emerald" | "standard";

/** Normalise a free-text tier into one of the palette keys. */
export function sponsorTierKey(tier: string | null | undefined): SponsorTierKey {
  const t = (tier ?? "").trim().toLowerCase();
  if (!t) return "standard";
  // Gold = the headline tiers. Covers the canonical club_sponsors_board values
  // ('title', 'presenting') as well as the free-text synonyms an admin types
  // into the older `sponsors.tier` column.
  if (t === "gold" || t === "platinum" || t === "title" || t === "presenting" || t === "principal")
    return "gold";
  // Emerald = the endorsed-but-not-headline tiers.
  if (t === "emerald" || t === "silver" || t === "official" || t === "partner") return "emerald";
  // 'community' and anything unrecognised stay neutral.
  return "standard";
}

/** Tailwind classes for the sponsor pill, per tier. */
export function sponsorTierPillClass(tier: string | null | undefined): string {
  switch (sponsorTierKey(tier)) {
    case "gold":
      return "border-gold/60 bg-gold/10 text-gold";
    case "emerald":
      return "border-primary/50 bg-primary/10 text-primary";
    default:
      return "border-border bg-card text-pearl";
  }
}

/** Human label shown next to the sponsor name; null when there is nothing to say. */
export function sponsorTierLabel(tier: string | null | undefined): string | null {
  const raw = (tier ?? "").trim();
  if (!raw) return null;
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}
