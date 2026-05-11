/**
 * Play-format whitelist used by both client and server. Kept in its own
 * client-safe module so unit tests can import it without pulling in the
 * server-fn middleware chain.
 */
export const PLAY_FORMATS_BY_SPORT: Record<string, readonly string[]> = {
  Football: ["5v5", "7v7", "9v9", "11v11"],
  Futsal: ["4v4", "5v5", "6v6"],
};

export function sanitizePlayFormat(
  sportName: string | null | undefined,
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const allowed = sportName ? PLAY_FORMATS_BY_SPORT[sportName] : undefined;
  if (!allowed) return null;
  return allowed.includes(value) ? value : null;
}
