/**
 * ILWIR Honours — the conduct code, as data both sides of the wire can hash.
 *
 * T031 (022 / lane LG / FR-040) moved conduct acceptance out of localStorage and
 * into `league_conduct_acceptances`. The gate is a hash: the client sends
 * `conduct_version_hash`, the server recomputes the hash of the text in force and
 * refuses anything else with `[conduct_required]`.
 *
 * That only works if both sides hash the SAME bytes. This module is the single
 * definition of the default text on the client, and
 * `supabase/migrations/20261022090000_league_conduct_acceptances.sql` holds the
 * server's copy. `src/test/022-lg-conduct-gate.test.ts` asserts the two are
 * byte-identical, so the gate can never silently disagree with itself.
 *
 * No framework imports: this runs in the browser, in a server function, and in
 * a plain Node test.
 */

/** The default conduct text, used when a season sets none of its own. */
export const DEFAULT_CONDUCT_MARKDOWN = `# ILWIR Honours — Code of Conduct

**Show up, on time.** Confirm only what you can honour. Late or no-show without notice costs your reliability score.

**Play it clean.** No ball abuse, no racquet abuse, no calling lines in your own favour. Report the true score.

**Respect every player.** Every background, every level, every language. Trash talk that targets a person is not banter.

**Protect the young.** Players under 18 play with a parent or guardian monitoring. Adults never arrange private contact.

**Zero tolerance.** Harassment of any kind ends a season. Report it in-app — it is reviewed, not ignored.`;

/** The error code the server functions refuse with. Clients match on it. */
export const CONDUCT_REQUIRED_CODE = "conduct_required";

/** A hash the client can never produce by accident: the backfill literal. */
export const LEGACY_CONDUCT_HASH = "legacy";

/** sha256 of the trimmed text, lowercase hex — identical to Postgres
 *  `encode(sha256(convert_to(btrim(md), 'UTF8')), 'hex')`. */
export async function conductVersionHash(markdown: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      "conduct hash needs WebCrypto (crypto.subtle); this runtime does not provide it",
    );
  }
  const bytes = new TextEncoder().encode(markdown.trim());
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * The hash the server will demand for a season: the organizer's own text when
 * they wrote one, else the default. Trimming and the empty-string fallback
 * mirror `public.league_conduct_effective_markdown`.
 */
export async function expectedConductHash(
  codeOfConductMd: string | null | undefined,
): Promise<string> {
  const own = typeof codeOfConductMd === "string" ? codeOfConductMd.trim() : "";
  return conductVersionHash(own.length > 0 ? own : DEFAULT_CONDUCT_MARKDOWN);
}

/** True when a caller-supplied hash is the one in force. Never throws. */
export async function conductHashMatches(
  supplied: string | null | undefined,
  codeOfConductMd: string | null | undefined,
): Promise<boolean> {
  if (typeof supplied !== "string" || supplied.length === 0) return false;
  return supplied === (await expectedConductHash(codeOfConductMd));
}

/** The refusal a player sees when they skipped, or re-opened a stale tab on, the code. */
export function conductRequiredMessage(): string {
  return `${CONDUCT_REQUIRED_CODE}: accept the current Code of Conduct before joining`;
}
