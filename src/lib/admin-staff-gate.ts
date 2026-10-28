/**
 * Client-side cache for the /admin staff check.
 *
 * Why this exists: the /admin layout's beforeLoad runs a server fn
 * (`getStaffRole`) that costs two network hops — a JWKS-backed claim check in
 * `requireSupabaseAuth` and a roles read. The router preloads on hover
 * (`defaultPreload: "intent"`, `defaultPreloadStaleTime: 0`), so before this
 * cache every hover spent both hops, and one cold-isolate miss past the 8 s cap
 * parked the /admin match in error. The console then showed
 * "Admin unavailable — admin staff check timed out after 8000ms" on every tab
 * click until a hard reload.
 *
 * The cache is UX only. It decides whether to render the console shell; every
 * server function still enforces the real role, so a forged entry buys nothing
 * but a page full of refusals.
 *
 * Storage is sessionStorage, keyed by user id, so:
 *  - a hard reload reuses the answer (the reload case the owner hit);
 *  - signing in as someone else cannot read the previous user's entry;
 *  - closing the tab clears it.
 */

const STORAGE_KEY = "ilwir.admin.staff-gate.v1";

/** How long a successful answer is trusted. Short enough to notice a role change. */
export const STAFF_GATE_TTL_MS = 10 * 60_000;

/** First attempt. A cold Worker plus a cold Supabase connection can take a few seconds. */
const DEFAULT_TIMEOUT_MS = 15_000;
/** Retry cap. Never longer than the first attempt. */
const RETRY_TIMEOUT_MS = 8_000;

type Entry = { isStaff: boolean; at: number };
type Store = Record<string, Entry>;

function readStore(): Store {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Store;
  } catch {
    return {};
  }
}

function writeStore(store: Store): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* private mode or quota — the in-memory answer for this page still works */
  }
}

function entryFor(userId: string): Entry | null {
  if (!userId) return null;
  const entry = readStore()[userId];
  if (!entry || typeof entry.isStaff !== "boolean" || typeof entry.at !== "number") return null;
  return entry;
}

/** The cached answer if it is still inside the TTL, else null. */
export function readStaffGate(userId: string, now: number = Date.now()): boolean | null {
  const entry = entryFor(userId);
  if (!entry) return null;
  if (now - entry.at >= STAFF_GATE_TTL_MS) return null;
  return entry.isStaff;
}

/** The last answer regardless of age — used only when a fresh check fails. */
export function readStaleStaffGate(userId: string): boolean | null {
  return entryFor(userId)?.isStaff ?? null;
}

export function writeStaffGate(userId: string, isStaff: boolean, now: number = Date.now()): void {
  if (!userId) return;
  const store = readStore();
  store[userId] = { isStaff, at: now };
  writeStore(store);
}

export function clearStaffGate(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export type StaffGateResult = { isStaff: boolean };

export type EnsureStaffAccessInput = {
  userId: string;
  check: () => Promise<StaffGateResult>;
  /** Injected in tests so the TTL can be crossed without waiting. */
  now?: () => number;
  /** Injected in tests; production uses DEFAULT_TIMEOUT_MS. */
  timeoutMs?: number;
};

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

/**
 * Resolve whether `userId` may open the admin console.
 *
 * Order:
 *  1. a fresh cache entry — no network;
 *  2. the check, capped, with one retry when the cap was the problem;
 *  3. the last known answer, even if stale, so a flaky network never blanks a
 *     console the user was just using;
 *  4. throw — and only then does the route show its error panel.
 *
 * A non-timeout failure (401, 403, a missing env var) is never retried and
 * never served from cache: those are answers, not accidents.
 */
export async function ensureStaffAccess({
  userId,
  check,
  now = Date.now,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: EnsureStaffAccessInput): Promise<boolean> {
  const fresh = readStaffGate(userId, now());
  if (fresh !== null) return fresh;

  const { withTimeout } = await import("@/lib/timeout");

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const cap = attempt === 0 ? timeoutMs : Math.min(timeoutMs, RETRY_TIMEOUT_MS);
    try {
      const result = await withTimeout(check(), cap, "admin staff check");
      const isStaff = result?.isStaff === true;
      writeStaffGate(userId, isStaff, now());
      return isStaff;
    } catch (error) {
      if (!isTimeout(error)) throw error;
      if (attempt === 1) break;
    }
  }

  const stale = readStaleStaffGate(userId);
  if (stale !== null) return stale;

  throw new Error("Couldn't verify admin access. Check your connection and try again.");
}
