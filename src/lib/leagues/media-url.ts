/**
 * Pasted media links for league fixtures (spec 024 FR-031, FR-032).
 *
 * Captains and staff paste a link to a match video or photo album. Nothing is
 * uploaded: this module only decides whether a pasted string is an acceptable
 * link. It is pure (no I/O, no DB) so the same rules run in the browser form,
 * the server function and the MCP tool.
 *
 * Refusals are deliberate: only https, only allow-listed hosts, no credentials,
 * no file-input shapes. A link that passes here is still shown as an external
 * link; it is never embedded or fetched by this module.
 */

/** Hosts a pasted league media link may point at. Exact host match only. */
export const LEAGUE_MEDIA_HOST_ALLOWLIST = [
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "photos.app.goo.gl",
  "photos.google.com",
] as const;

/** The only media kinds a link can be filed under. */
export const LEAGUE_MEDIA_KINDS = ["full_match", "veo", "gallery"] as const;

export type LeagueMediaKind = (typeof LEAGUE_MEDIA_KINDS)[number];

export const LEAGUE_MEDIA_LABEL_MAX = 60;
export const LEAGUE_MEDIA_URL_MAX = 2048;

/** Keys that would mean a file was supplied instead of a link. Refused outright. */
const FILE_INPUT_KEYS = ["file", "files", "blob", "upload"] as const;

export type LeagueMediaRefusal =
  | "invalid_shape"
  | "file_input_not_allowed"
  | "url_required"
  | "url_too_long"
  | "url_invalid"
  | "protocol_not_https"
  | "credentials_not_allowed"
  | "host_not_allowed"
  | "label_invalid"
  | "label_too_long"
  | "kind_not_allowed";

export type LeagueMediaValidation =
  | { ok: true; url: string; host: string; kind: LeagueMediaKind; label: string }
  | { ok: false; reason: LeagueMediaRefusal };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Validates one pasted league media link.
 *
 * Input shape: `{ url: string; label: string; kind: LeagueMediaKind }`.
 * `label` is trimmed and capped at 60 characters. Anything other than a string
 * `url` (a File, Blob or object) is refused, as is any input carrying a
 * `file`, `files`, `blob` or `upload` field.
 */
export function validateLeagueMediaUrl(input: unknown): LeagueMediaValidation {
  if (!isPlainObject(input)) return { ok: false, reason: "invalid_shape" };

  for (const key of FILE_INPUT_KEYS) {
    if (key in input) return { ok: false, reason: "file_input_not_allowed" };
  }

  const { url, label, kind } = input;

  if (typeof url !== "string") return { ok: false, reason: "invalid_shape" };
  const trimmedUrl = url.trim();
  if (trimmedUrl.length === 0) return { ok: false, reason: "url_required" };
  if (trimmedUrl.length > LEAGUE_MEDIA_URL_MAX) return { ok: false, reason: "url_too_long" };

  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl);
  } catch {
    return { ok: false, reason: "url_invalid" };
  }

  if (parsed.protocol !== "https:") return { ok: false, reason: "protocol_not_https" };
  if (parsed.username !== "" || parsed.password !== "") {
    return { ok: false, reason: "credentials_not_allowed" };
  }

  const host = parsed.hostname.toLowerCase();
  if (!(LEAGUE_MEDIA_HOST_ALLOWLIST as readonly string[]).includes(host)) {
    return { ok: false, reason: "host_not_allowed" };
  }

  let cleanLabel = "";
  if (label !== undefined) {
    if (typeof label !== "string") return { ok: false, reason: "label_invalid" };
    cleanLabel = label.trim();
    if (cleanLabel.length > LEAGUE_MEDIA_LABEL_MAX) {
      return { ok: false, reason: "label_too_long" };
    }
  }

  if (typeof kind !== "string" || !(LEAGUE_MEDIA_KINDS as readonly string[]).includes(kind)) {
    return { ok: false, reason: "kind_not_allowed" };
  }

  return {
    ok: true,
    url: parsed.toString(),
    host,
    kind: kind as LeagueMediaKind,
    label: cleanLabel,
  };
}
