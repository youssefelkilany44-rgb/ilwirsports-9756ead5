/**
 * 026 T045 — worship telemetry boundary (MSG-FR-15 / PRD 12).
 *
 * AGENTS.md: "Worship features remain free and private." That is a promise
 * about data, not only about price. Two shapes of leak have to be closed:
 *
 *  1. the pathname — `/deen` in a telemetry payload says "this player prays",
 *     and it is attached to every event by default;
 *  2. the detail — an event that survives the route check can still carry
 *     `prayer_logs`, `qiblaBearing`, `surah`, and so on.
 *
 * Both are closed here rather than at each call site, because a boundary that
 * each caller has to remember is not a boundary. The functions are total:
 * they never throw, and an unparseable path is treated as "not worship" so a
 * broken URL cannot silently disable diagnostics for the whole app.
 */

/**
 * Rooted prefixes that are worship surfaces. Matched on a path *segment*
 * boundary, so `/deen` matches `/deen` and `/deen/prayer` but never `/deenx`.
 */
export const WORSHIP_PREFIXES = [
  "/deen",
  "/worship",
  "/prayer",
  "/prayer-times",
  "/qibla",
  "/mosque",
  "/quran",
] as const;

/**
 * Key fragments that describe worship activity. Deliberately broad: dropping
 * a harmless key costs one lost diagnostic field, while keeping a worship key
 * breaks the privacy promise. Matched case-insensitively against the key.
 */
const WORSHIP_KEY =
  /prayer|worship|deen|qibla|mosque|masjid|salah|salat|sunnah|dhikr|zikr|quran|qur'?an|surah|ayah|hafiz|hifz|fasting|iftar|suhoor|tahajjud|tarawih|wudu|ablution|imam|khutbah/i;

/** True when `path` is a worship surface. Unparseable input is `false`. */
export function isWorshipPath(path: string | null | undefined): boolean {
  if (!path || typeof path !== "string") return false;
  // Strip query/hash: `/deen?tab=prayer` is still `/deen`.
  const clean = path.split("?")[0].split("#")[0];
  return WORSHIP_PREFIXES.some((p) => clean === p || clean.startsWith(`${p}/`));
}

/** `null` for a worship path, the path unchanged otherwise. */
export function redactRoute(path: string | null | undefined): string | null {
  if (!path || typeof path !== "string") return null;
  return isWorshipPath(path) ? null : path;
}

/** True when a payload key names worship activity. */
export function isWorshipKey(key: string): boolean {
  return WORSHIP_KEY.test(key);
}

/**
 * Sanitise an event's detail payload for a given route.
 *
 * Two rules, in order:
 *  - on a worship surface the detail is dropped **entirely**. Key filtering
 *    cannot see a worship *value* behind a generic key (`mode: "deen"`), and
 *    an event that happened during worship has no diagnostic value worth the
 *    risk;
 *  - anywhere else, worship-shaped keys are dropped so a caller cannot smuggle
 *    a prayer payload through a normal page.
 */
export function worshipSafeDetails<T extends Record<string, unknown>>(
  details: T | undefined,
  route: string | null | undefined,
): T | undefined {
  if (!details) return undefined;
  if (isWorshipPath(route)) return undefined;
  return stripWorshipFields(details);
}

/**
 * Deep-copy `value`, dropping every object key that names worship activity.
 * Arrays keep their shape; dropped object entries simply disappear. Primitives
 * and functions pass through untouched.
 */
export function stripWorshipFields<T>(value: T): T {
  return walk(value) as T;
}

function walk(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(walk);
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (isWorshipKey(k)) continue;
    out[k] = walk(v);
  }
  return out;
}
