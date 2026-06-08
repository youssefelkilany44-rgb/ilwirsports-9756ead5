/**
 * Pure helpers for /play sponsor + Adsterra slot logic.
 * Extracted so unit tests can lock the contract before e2e.
 */

export type PlaySponsorLike = {
  id: string;
  name: string;
  play_page_order: number;
  show_on_play_page?: boolean;
  active?: boolean;
};

export type PlayConfigParsed = {
  adEnabled: boolean;
  adScriptId: string | null;
  adPosition: number;
};

/**
 * Filter sponsors for the /play page: active + show_on_play_page,
 * then ordered by play_page_order ascending. Stable on ties via id.
 */
export function filterAndSortPlaySponsors<T extends PlaySponsorLike>(
  rows: readonly T[] | null | undefined,
): T[] {
  if (!rows || !Array.isArray(rows)) return [];
  return rows
    .filter(
      (r) =>
        (r.active === undefined || r.active === true) &&
        (r.show_on_play_page === undefined || r.show_on_play_page === true),
    )
    .slice()
    .sort((a, b) => {
      const ao = Number.isFinite(a.play_page_order) ? a.play_page_order : 999;
      const bo = Number.isFinite(b.play_page_order) ? b.play_page_order : 999;
      if (ao !== bo) return ao - bo;
      return a.id.localeCompare(b.id);
    });
}

/**
 * Defensive parse of the play_page_config JSON map. Never throws;
 * malformed values fall back to safe defaults.
 *
 * adEnabled is only true when both `ad_enabled` is truthy AND
 * `ad_script_id` is a non-empty trimmed string of allowed chars.
 */
const SCRIPT_ID_RE = /^[A-Za-z0-9_-]{4,}$/;

export function parsePlayPageConfig(
  raw: Record<string, unknown> | null | undefined,
): PlayConfigParsed {
  const r = (raw ?? {}) as Record<string, unknown>;
  const enabledRaw = r.ad_enabled;
  const enabled = enabledRaw === true || enabledRaw === "true";

  const sid = typeof r.ad_script_id === "string" ? r.ad_script_id.trim() : "";
  const scriptId = sid.length > 0 && SCRIPT_ID_RE.test(sid) ? sid : null;

  const posNum = Number(r.ad_position);
  const adPosition = Number.isFinite(posNum) && posNum >= 1 ? Math.floor(posNum) : 1;

  return { adEnabled: enabled && scriptId !== null, adScriptId: scriptId, adPosition };
}

/**
 * Compute the insertion index for the Adsterra slot. Clamps to the
 * visible item range so it never throws on out-of-bounds positions.
 */
export function computeAdInsertIndex(
  sponsorCount: number,
  adPosition: number,
): number {
  const target = adPosition - 1;
  return Math.min(Math.max(target, 0), Math.max(sponsorCount, 0));
}
