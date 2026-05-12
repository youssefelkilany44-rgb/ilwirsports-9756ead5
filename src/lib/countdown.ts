// Pure countdown helpers. UTC-instant math so results are timezone/DST-agnostic.
// (UI code formats display strings with the user's locale separately.)

export const SOON_MS = 7 * 86400_000;

export function formatCountdown(msLeft: number): string {
  if (msLeft <= 0) return "0d 0h 0m";
  const days = Math.floor(msLeft / 86400_000);
  const hours = Math.floor((msLeft % 86400_000) / 3600_000);
  const mins = Math.floor((msLeft % 3600_000) / 60_000);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export type CountdownState = {
  msLeft: number;
  expired: boolean;
  expiringSoon: boolean;
};

export function computeCountdown(
  expiresAtIso: string | null | undefined,
  nowMs: number,
  soonMs: number = SOON_MS,
): CountdownState {
  if (!expiresAtIso) return { msLeft: 0, expired: false, expiringSoon: false };
  const exp = new Date(expiresAtIso).getTime();
  const msLeft = exp - nowMs;
  const expired = msLeft <= 0;
  const expiringSoon = !expired && msLeft <= soonMs;
  return { msLeft, expired, expiringSoon };
}
