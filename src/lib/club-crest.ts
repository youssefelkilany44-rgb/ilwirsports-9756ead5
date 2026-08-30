/**
 * Club crest — a real identity mark for a club that has never uploaded a logo.
 *
 * Every club without `logo_url` used to render the SAME fallback: a small gold
 * `Crown` in the list, a gold `Trophy` on the detail page, and a hardcoded green
 * gradient banner. With ~113 public hubs in the directory that produced a screen
 * of 113 identical grey squares — which is what made the Clubs tab read as dull
 * and mazelike. It was not a styling problem. It was an IDENTITY problem: there
 * was nothing on screen that distinguished one club from the next.
 *
 * So a logo-less club now gets a crest DERIVED from the club itself: a shape, a
 * palette and a monogram, all chosen deterministically from its id. Same club,
 * same crest, forever — on the card, on the hero, in a share sheet, on the
 * public SEO page, and on the server-rendered OG image if one is ever added.
 *
 * Two rules keep it from looking generated:
 *
 *  1. The palette set is CURATED, not a hue rotation. A random hue produces
 *     lilacs and mustards that have never appeared in this product. Every
 *     palette here is a metal or a jewel tone that sits inside the ILWIR world,
 *     so a wall of crests still reads as one brand.
 *  2. The monogram comes from the words a person would actually abbreviate —
 *     "FC", "Club", "Sports" are noise, not initials.
 *
 * Pure and dependency-free so it can be tested without a renderer: the Clubs tab
 * is behind auth and cannot be opened in a verification pass.
 */

/** Words that carry no identity — a person abbreviating the club skips these. */
const NOISE_WORDS = new Set([
  "fc",
  "sc",
  "cf",
  "afc",
  "club",
  "clubs",
  "the",
  "of",
  "and",
  "de",
  "da",
  "du",
  "sports",
  "sport",
  "sporting",
  "team",
  "united",
  "athletic",
  "athletics",
  "academy",
  "society",
  "association",
  "kelab",
  "persatuan",
  "pasukan",
  "sukan",
]);

/**
 * 1–2 letters to sit inside the crest.
 *
 * Prefers the initials of the first two MEANINGFUL words ("Subang Jaya Futsal"
 * → SJ, "FC Damansara" → DA, not FD). Falls back to the first two characters of
 * a single-word name, and to a neutral mark when the name carries no letters at
 * all — an emoji-only or CJK name must not render an empty crest.
 */
export function clubInitials(name: string | null | undefined): string {
  const raw = (name ?? "").normalize("NFKD");
  const words = raw
    .split(/[\s\-_/&·,.]+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  if (words.length === 0) return "•";

  const meaningful = words.filter((w) => !NOISE_WORDS.has(w.toLowerCase()));
  const pool = meaningful.length > 0 ? meaningful : words;

  if (pool.length >= 2) {
    return (pool[0]![0]! + pool[1]![0]!).toUpperCase();
  }
  const only = pool[0]!;
  return (only.length >= 2 ? only.slice(0, 2) : only).toUpperCase();
}

/**
 * FNV-1a, 32-bit. Chosen over `hashCode`-style shift arithmetic because it
 * distributes short, similar strings (uuids sharing a prefix, "Team A"/"Team B")
 * across the palette set instead of clumping them onto one colour.
 */
export function crestSeed(input: string | null | undefined): number {
  let hash = 0x811c9dc5;
  const s = input ?? "";
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export type CrestPalette = {
  /** Stable key — used in tests and as a debug handle, never shown to a user. */
  id: string;
  /** Body gradient, dark stop first: crests are struck metal, not flat chips. */
  from: string;
  to: string;
  /** Rim / monogram ink. Always the lighter member of the pair. */
  rim: string;
};

/**
 * Eight metals and jewel tones. Deliberately NOT a hue rotation — a generated
 * hue wheel yields colours (lilac, mustard, hot pink) that appear nowhere else
 * in this product, and a directory full of them stops reading as one brand.
 */
export const CREST_PALETTES: readonly CrestPalette[] = [
  { id: "emerald", from: "#06281E", to: "#0FAE72", rim: "#36D399" },
  { id: "gold", from: "#2A1D06", to: "#B4862F", rim: "#D4A857" },
  { id: "graphite", from: "#141414", to: "#4A4A4A", rim: "#A3A3A3" },
  { id: "midnight", from: "#0A1428", to: "#1D3F80", rim: "#6D9BE6" },
  { id: "oxblood", from: "#240B0F", to: "#7A1F2B", rim: "#C2606C" },
  { id: "teal", from: "#04211F", to: "#0E6E68", rim: "#3FBAB0" },
  { id: "bronze", from: "#241408", to: "#8A4B1E", rim: "#C9865A" },
  { id: "slate", from: "#0D1418", to: "#33505C", rim: "#7FA6B5" },
] as const;

/** Crest silhouettes. Three shapes × eight palettes × the monogram. */
export const CREST_SHAPES = ["shield", "disc", "hex"] as const;
export type CrestShape = (typeof CREST_SHAPES)[number];

export type Crest = {
  initials: string;
  palette: CrestPalette;
  shape: CrestShape;
};

/**
 * The crest for a club.
 *
 * Keyed on `id` rather than `name` so renaming a club does not silently hand it
 * a different badge — a club's crest is part of its identity, and a directory
 * page that changes colour after an edit reads as a bug. The name is only ever
 * read for the monogram.
 *
 * Shape and palette are drawn from DIFFERENT parts of the hash so two clubs
 * sharing a palette rarely also share a silhouette.
 */
export function clubCrest(club: {
  id?: string | null;
  name?: string | null;
}): Crest {
  const seed = crestSeed(club.id ?? club.name ?? "");
  return {
    initials: clubInitials(club.name),
    palette: CREST_PALETTES[seed % CREST_PALETTES.length]!,
    shape: CREST_SHAPES[(seed >>> 11) % CREST_SHAPES.length]!,
  };
}

/**
 * The hero banner for a club with no `banner_url`.
 *
 * Was `linear-gradient(135deg,#0e3a2c,#1c5b46)` — hardcoded, so all 113 hubs had
 * literally the same header image. Now it is tinted from the club's own crest,
 * which makes the detail page feel like it belongs to that club and makes the
 * back-and-forth between list and page legible.
 */
export function clubBannerGradient(club: { id?: string | null; name?: string | null }): string {
  const { palette } = clubCrest(club);
  return `linear-gradient(135deg, ${palette.from} 0%, ${palette.to} 100%)`;
}

/** SVG path for a crest silhouette on a 0 0 64 64 viewBox. */
export function crestPath(shape: CrestShape): string {
  switch (shape) {
    case "disc":
      return "M32 3a29 29 0 1 1 0 58 29 29 0 0 1 0-58Z";
    case "hex":
      return "M32 2 58 17v30L32 62 6 47V17L32 2Z";
    case "shield":
    default:
      // Classic football-badge shield: flat shoulders, tapered point.
      return "M32 2 58 9v25c0 13-11 22-26 28C17 56 6 47 6 34V9L32 2Z";
  }
}
