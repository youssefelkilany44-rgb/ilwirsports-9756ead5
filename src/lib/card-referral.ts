/**
 * card-referral — captures the sharer handle when a visitor lands on
 * /u/{handle}?ref=card and replays it once after the visitor signs up,
 * crediting the sharer +50 XP via `record_card_referral`.
 *
 * - SSR/web-safe (guards all `window` access).
 * - 30-day TTL so stale refs don't credit months later.
 * - Idempotent: server enforces single-credit per (sharer, joined) and
 *   blocks self-referral; this helper just clears the stored ref on any
 *   resolved response.
 */
const KEY = "ilwir_card_ref";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

type Stored = { handle: string; ts: number };

function isBrowser() {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

export function captureCardRef(handle: string | null | undefined) {
  if (!isBrowser() || !handle) return;
  try {
    const trimmed = String(handle).trim().replace(/^@/, "");
    if (!trimmed) return;
    const payload: Stored = { handle: trimmed.toLowerCase(), ts: Date.now() };
    localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    /* swallow */
  }
}

export function readPendingCardRef(): string | null {
  if (!isBrowser()) return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Stored;
    if (!parsed?.handle || typeof parsed.ts !== "number") return null;
    if (Date.now() - parsed.ts > TTL_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    return parsed.handle;
  } catch {
    return null;
  }
}

export function clearPendingCardRef() {
  if (!isBrowser()) return;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* swallow */
  }
}

/**
 * Fire the referral credit using a server-fn caller passed by the consumer
 * (keeps this module client-bundle-light — no server-fn import here).
 */
export async function claimPendingCardRef(
  call: (args: { data: { sharerHandle: string } }) => Promise<unknown>,
) {
  const handle = readPendingCardRef();
  if (!handle) return;
  try {
    await call({ data: { sharerHandle: handle } });
  } catch {
    /* silent */
  } finally {
    clearPendingCardRef();
  }
}
