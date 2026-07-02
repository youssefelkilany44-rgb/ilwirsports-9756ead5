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
  /** Legacy: single vendor ID (kept for back-compat with existing configs & tests). */
  adScriptId: string | null;
  /** New: full script URL parsed from a pasted Adsterra snippet. */
  adsterraScriptUrl: string | null;
  /** New: full container id (e.g. `container-<hash>`) parsed from the snippet. */
  adsterraContainerId: string | null;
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

const SCRIPT_ID_RE = /^[A-Za-z0-9_-]{4,}$/;
const CONTAINER_ID_RE = /^container-[A-Za-z0-9_-]{4,}$/;

/**
 * Defensive parse of the play_page_config JSON map. Never throws;
 * malformed values fall back to safe defaults.
 *
 * `adEnabled` requires the `ad_enabled` toggle AND either a legacy
 * `ad_script_id` OR the new (`adsterra_script_url` + `adsterra_container_id`)
 * pair produced by the paste-full-snippet flow.
 */
export function parsePlayPageConfig(
  raw: Record<string, unknown> | null | undefined,
): PlayConfigParsed {
  const r = (raw ?? {}) as Record<string, unknown>;
  const enabledRaw = r.ad_enabled;
  const enabled = enabledRaw === true || enabledRaw === "true";

  const sid = typeof r.ad_script_id === "string" ? r.ad_script_id.trim() : "";
  const scriptId = sid.length > 0 && SCRIPT_ID_RE.test(sid) ? sid : null;

  const rawUrl = typeof r.adsterra_script_url === "string" ? r.adsterra_script_url.trim() : "";
  let url: string | null = null;
  if (rawUrl) {
    try {
      const u = new URL(rawUrl);
      if (/^https?:$/.test(u.protocol)) url = rawUrl;
    } catch {
      url = null;
    }
  }
  const rawCid = typeof r.adsterra_container_id === "string" ? r.adsterra_container_id.trim() : "";
  const cid = rawCid && CONTAINER_ID_RE.test(rawCid) ? rawCid : null;

  const posNum = Number(r.ad_position);
  const adPosition = Number.isFinite(posNum) && posNum >= 1 ? Math.floor(posNum) : 1;

  const hasAny = (url !== null && cid !== null) || scriptId !== null;
  return {
    adEnabled: enabled && hasAny,
    adScriptId: scriptId,
    adsterraScriptUrl: url,
    adsterraContainerId: cid,
    adPosition,
  };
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

/**
 * Parse an Adsterra Native Banner snippet (pasted verbatim from the Adsterra
 * publisher dashboard) into its `{ scriptUrl, containerId }` pair.
 *
 * Returns `null` if the snippet doesn't contain BOTH a recognizable
 * `<script src="...">` tag and a matching `<div id="container-...">`.
 * The container id suffix MUST appear in the script URL — Adsterra's real
 * snippets always embed the same hash in both — so we can reject look-alike
 * / mismatched paste.
 */
export function parseAdsterraSnippet(
  input: string | null | undefined,
): { scriptUrl: string; containerId: string } | null {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (!text) return null;
  const srcMatch = /<script[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/i.exec(text);
  const idMatch = /<div[^>]*\bid\s*=\s*["'](container-[A-Za-z0-9_-]+)["'][^>]*>/i.exec(text);
  if (!srcMatch || !idMatch) return null;
  let scriptUrl = srcMatch[1].trim();
  const containerId = idMatch[1].trim();
  if (scriptUrl.startsWith("//")) scriptUrl = "https:" + scriptUrl;
  const suffix = containerId.replace(/^container-/, "");
  if (!suffix || !scriptUrl.includes(suffix)) return null;
  try {
    const u = new URL(scriptUrl);
    if (!/^https?:$/.test(u.protocol)) return null;
  } catch {
    return null;
  }
  if (!CONTAINER_ID_RE.test(containerId)) return null;
  return { scriptUrl, containerId };
}
