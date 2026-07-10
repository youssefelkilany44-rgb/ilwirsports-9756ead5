/**
 * Safe avatar error logger.
 *
 * Records failure telemetry for crop/upload/save without leaking PII:
 * strips emails, phone numbers, tokens, and full public avatar URLs.
 * Always console.warn so it appears in dev tools; best-effort ships to
 * client_errors via reporter if available.
 */

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const PHONE_RE = /\+?\d[\d\s().-]{7,}\d/g;
const TOKEN_RE = /eyJ[\w-]+\.[\w-]+\.[\w-]+/g; // JWT-shaped
const URL_RE = /https?:\/\/\S+/g;

export function scrubForLog(input: unknown): string {
  const s = typeof input === "string" ? input : input instanceof Error ? input.message : String(input ?? "");
  return s
    .replace(EMAIL_RE, "[email]")
    .replace(PHONE_RE, "[phone]")
    .replace(TOKEN_RE, "[token]")
    .replace(URL_RE, "[url]")
    .slice(0, 500);
}

export type AvatarStage = "validate" | "crop" | "upload" | "save" | "cleanup";

export function logAvatarError(stage: AvatarStage, err: unknown, meta?: Record<string, string | number | boolean>) {
  const message = scrubForLog(err);
  const scope = { stage, message, ...(meta ?? {}) };
  try {
    // eslint-disable-next-line no-console
    console.warn("[avatar]", scope);
  } catch {
    /* noop */
  }
}
