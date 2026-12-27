/**
 * Server-side canonical prayer composer.
 *
 * This module is the SERVER SIDE OF TRUTH for how ILWIR resolves prayer
 * timings from coordinates. It runs inside server-function handlers only —
 * the filename ends in `.server.ts` so the build strips it from every
 * client bundle. Any client code that needs prayer timings must go through
 * a server function (e.g. `getPrayerTimes`) that internally delegates
 * here, or the client wrapper `getCanonicalPrayerTimes` (which itself
 * calls that server function).
 *
 * Authority order — identical to the pure `resolvePrayerAuthorityPlan`:
 *   1. JAKIM e-Solat  (Malaysia, mapped zones)          → OFFICIAL
 *   2. MUIS           (Singapore geofence)              → OFFICIAL
 *   3. Diyanet mirror (Turkey, mapped districts)        → CALCULATED
 *   4. AlAdhan        (regional calc method fallback)   → CALCULATED
 *
 * Each attempt fetches via direct HTTP so we never route through another
 * server-function RPC stub (which would leave the callee out of the
 * per-request manifest and break in production).
 */
import {
  chooseJakimPeriod,
  describeDiyanetAuthority,
  isValidIanaTimezone,
  localDateInTz,
  parseJakimRowDate,
  resolvePrayerMethod,
  resolveJakimZoneDetailed,
  type JakimZone,
  type PrayerMethod,
} from "@/lib/prayer-reference";
import { resolvePrayerAuthorityPlan } from "@/lib/prayer-canonical";

export type PrayerAuthority =
  | { kind: "official"; label: string; sublabel: string }
  | { kind: "calculated"; method: PrayerMethod };

/**
 * JAKIM source authority and coordinate-to-zone assignment are separate
 * facts: the timetable is official, while this nearest-centroid mapping is
 * approximate even when a state polygon narrows the candidate zones.
 */
export type PrayerZoneAssignment = {
  method: "nearest-centroid";
  zone: JakimZone;
  state: string | null;
  stateGuarded: boolean;
};

export type CanonicalTimings = {
  Fajr: string;
  Syuruk?: string;
  Dhuhr: string;
  Asr: string;
  Maghrib: string;
  Isha: string;
};

export type CanonicalPrayerResult = {
  timings: CanonicalTimings;
  timezone: string | null;
  /** YYYY-MM-DD in venue-local timezone. */
  date: string;
  authority: PrayerAuthority;
  fetchedAt: number;
  /** True only when we intended to reach an official authority (e.g. JAKIM
   * for a Malaysian coord) but every attempt failed due to network/API
   * errors, forcing a calculated fallback. UI should surface this as
   * "Estimated — official time temporarily unavailable". */
  estimated?: boolean;
  /** Approximate coordinate mapping metadata; present for JAKIM results only. */
  zoneAssignment?: PrayerZoneAssignment;
};

const HHmm = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const ampm = v.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampm) {
    let h = Number(ampm[1]);
    const suf = ampm[3].toUpperCase();
    if (suf === "PM" && h < 12) h += 12;
    if (suf === "AM" && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${ampm[2]}`;
  }
  const raw = v.match(/^(\d{2}):(\d{2})/);
  return raw ? `${raw[1]}:${raw[2]}` : null;
};

const FETCH_TIMEOUT_MS = 8000;

async function fetchJson(url: string, signal?: AbortSignal): Promise<any> {
  const ctrl = new AbortController();
  const outer = signal;
  const onAbort = () => ctrl.abort();
  if (outer) outer.addEventListener("abort", onAbort, { once: true });
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(`upstream_${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
    if (outer) outer.removeEventListener("abort", onAbort);
  }
}

async function tryJakim(zoneCode: string, targetKl: string, signal?: AbortSignal) {
  const todayKl = localDateInTz(new Date(), "Asia/Kuala_Lumpur");
  const primary = chooseJakimPeriod(todayKl, targetKl);
  // e-Solat's period=week endpoint has been answering HTTP 500 while
  // period=today and period=month work. Try the chosen window first, then a
  // fallback window that also contains the target date so an official JAKIM
  // row is still served when one endpoint is down.
  const periods: string[] = primary === "week" ? ["week", "month", "today"] : ["month", "today"];
  for (const period of periods) {
    try {
      const url = `https://www.e-solat.gov.my/index.php?r=esolatApi/takwimsolat&period=${period}&zone=${encodeURIComponent(zoneCode)}`;
      const j = await fetchJson(url, signal);
      if (j?.status !== "OK!") continue;
      const rows: any[] = Array.isArray(j?.prayerTime) ? j.prayerTime : [];
      const row = rows.find((r) => parseJakimRowDate(r?.date) === targetKl);
      if (!row) continue;
      const f = HHmm(row.fajr),
        sy = HHmm(row.syuruk),
        d = HHmm(row.dhuhr),
        a = HHmm(row.asr),
        m = HHmm(row.maghrib),
        i = HHmm(row.isha);
      if (!f || !d || !a || !m || !i) continue;
      return { Fajr: f, ...(sy ? { Syuruk: sy } : {}), Dhuhr: d, Asr: a, Maghrib: m, Isha: i };
    } catch {
      continue;
    }
  }
  return null;
}

async function tryMuis(targetSg: string, signal?: AbortSignal) {
  const [y, m, d] = targetSg.split("-");
  const url = `https://www.muis.gov.sg/api/PrayerTime/GetPrayerTimeByDate?date=${d}-${m}-${y}`;
  const j = await fetchJson(url, signal);
  const row = Array.isArray(j) ? j[0] : (j?.data ?? j);
  if (!row || typeof row !== "object") return null;
  const g = (keys: string[]) => {
    for (const k of keys) if (row[k] != null) return row[k];
    return null;
  };
  const f = HHmm(g(["Subuh", "Fajr"])),
    dh = HHmm(g(["Zohor", "Dhuhr"])),
    a = HHmm(g(["Asar", "Asr"])),
    mg = HHmm(g(["Maghrib"])),
    i = HHmm(g(["Isyak", "Isha"]));
  if (!f || !dh || !a || !mg || !i) return null;
  return { Fajr: f, Dhuhr: dh, Asr: a, Maghrib: mg, Isha: i };
}

async function tryDiyanetMirror(districtId: string, targetTr: string, signal?: AbortSignal) {
  const url = `https://ezanvakti.emushaf.net/vakitler/${encodeURIComponent(districtId)}`;
  const j = await fetchJson(url, signal);
  if (!Array.isArray(j)) return null;
  const [ty, tm, td] = targetTr.split("-");
  const row = j.find((r: any) => r?.MiladiTarihKisa === `${td}.${tm}.${ty}`);
  if (!row) return null;
  const f = HHmm(row.Imsak),
    d = HHmm(row.Ogle),
    a = HHmm(row.Ikindi),
    m = HHmm(row.Aksam),
    i = HHmm(row.Yatsi);
  if (!f || !d || !a || !m || !i) return null;
  return { Fajr: f, Dhuhr: d, Asr: a, Maghrib: m, Isha: i };
}

async function tryAladhan(
  lat: number,
  lng: number,
  ref: Date,
  method: PrayerMethod,
  signal?: AbortSignal,
): Promise<{ timings: CanonicalTimings; timezone: string | null; date: string } | null> {
  const yyyy = ref.getUTCFullYear();
  const mm = String(ref.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ref.getUTCDate()).padStart(2, "0");
  const utcYmd = `${yyyy}-${mm}-${dd}`;
  const utcDate = `${dd}-${mm}-${yyyy}`;
  const url = `https://api.aladhan.com/v1/timings/${utcDate}?latitude=${lat}&longitude=${lng}&method=${method.id}`;
  const j = await fetchJson(url, signal);
  const tz: string | null = j?.data?.meta?.timezone ?? null;
  const validTz = isValidIanaTimezone(tz) ? tz : null;
  let raw = j?.data?.timings;
  let dateYmd = utcYmd;
  if (validTz) {
    const localYmd = localDateInTz(ref, validTz);
    if (localYmd !== utcYmd) {
      const [ly, lm, ld] = localYmd.split("-");
      const j2 = await fetchJson(
        `https://api.aladhan.com/v1/timings/${ld}-${lm}-${ly}?latitude=${lat}&longitude=${lng}&method=${method.id}`,
        signal,
      );
      raw = j2?.data?.timings ?? raw;
      dateYmd = localYmd;
    }
  }
  if (!raw) return null;
  const timings: CanonicalTimings = {
    Fajr: String(raw.Fajr ?? "").split(" ")[0] || "--:--",
    ...(raw.Sunrise ? { Syuruk: String(raw.Sunrise).split(" ")[0] } : {}),
    Dhuhr: String(raw.Dhuhr ?? "").split(" ")[0] || "--:--",
    Asr: String(raw.Asr ?? "").split(" ")[0] || "--:--",
    Maghrib: String(raw.Maghrib ?? "").split(" ")[0] || "--:--",
    Isha: String(raw.Isha ?? "").split(" ")[0] || "--:--",
  };
  return { timings, timezone: validTz, date: dateYmd };
}

/**
 * Compose canonical prayer timings for a coordinate. Never throws for
 * upstream authority failures — always falls back to AlAdhan calculated.
 * Throws only when AlAdhan itself fails (calling handlers surface this as
 * "prayer service unreachable").
 */
/**
 * Pin the resolved answer per venue and local date.
 *
 * The authority chain is not deterministic between calls: when e-Solat answers
 * we serve the official times, and when it does not we serve AlAdhan's
 * calculation, which differs by a minute on Isha and by twelve on Fajr. Two
 * loads of the same session therefore used to disagree.
 *
 * The first SUCCESSFUL resolution for a venue-day is pinned and served to
 * every later load. Failures are never pinned, so a transient outage cannot
 * make a venue permanently unanswerable.
 */
const PINNED_TTL_MS = 12 * 60 * 60_000;
const pinned = new Map<string, { at: number; value: CanonicalPrayerResult }>();

function pinKey(lat: number, lng: number, dateKey: string): string {
  // The authority identity is part of the key on purpose. Two venues ~110m
  // apart share a 3dp coordinate key, and at an authority boundary (the
  // Singapore/Malaysia causeway, a Diyanet district edge) they can belong to
  // different sources. Keying on the resolved authority as well means a
  // shared coordinate key can never hand one venue's official answer to a
  // venue whose authority is different.
  const plan = resolvePrayerAuthorityPlan(lat, lng);
  const authority = plan.attempts.length
    ? plan.attempts.map((a) => (a.kind === "jakim" ? `jakim:${a.zone.code}` : a.kind)).join("+")
    : `calc:${plan.fallback.id}`;
  return `${lat.toFixed(3)},${lng.toFixed(3)},${dateKey},${authority}`;
}

/** Test seam: clear the pin between cases. */
export function clearPinnedPrayerTimings(): void {
  pinned.clear();
}

export async function composeCanonicalTimings(input: {
  lat: number;
  lng: number;
  at?: Date | string | null;
  signal?: AbortSignal;
}): Promise<CanonicalPrayerResult> {
  const rawRef = input.at ? new Date(input.at) : new Date();
  const ref = Number.isNaN(rawRef.getTime()) ? new Date() : rawRef;
  const pinDateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ref);
  const key = pinKey(input.lat, input.lng, pinDateKey);
  const hitPin = pinned.get(key);
  if (hitPin && Date.now() - hitPin.at < PINNED_TTL_MS) return hitPin.value;

  const value = await composeCanonicalTimingsUnpinned(input);
  // Pin only a real answer. A throw, or a result with no timings, must never
  // become the pinned state for this venue-day.
  if (value && value.timings) pinned.set(key, { at: Date.now(), value });
  return value;
}

async function composeCanonicalTimingsUnpinned(input: {
  lat: number;
  lng: number;
  at?: Date | string | null;
  signal?: AbortSignal;
}): Promise<CanonicalPrayerResult> {
  const { lat, lng, signal } = input;
  const rawRef = input.at ? new Date(input.at) : new Date();
  const ref = Number.isNaN(rawRef.getTime()) ? new Date() : rawRef;
  const plan = resolvePrayerAuthorityPlan(lat, lng);

  // Track whether any attempt was an official-authority attempt (JAKIM /
  // MUIS). If so, and every attempt fails at the network layer, we tag the
  // eventual AlAdhan-calculated result as `estimated: true` so the UI can
  // show "Estimated — official time temporarily unavailable". Distinguishes
  // "zone unmapped" (no attempts planned — genuine calculated) from
  // "network failure" (official was attempted and failed).
  const officialWasPlanned = plan.attempts.some((a) => a.kind === "jakim" || a.kind === "muis");
  let officialAllFailed = officialWasPlanned;

  for (const attempt of plan.attempts) {
    // For JAKIM attempts we retry once with a short backoff before giving
    // up — most e-Solat glitches are transient rate-limits.
    const maxTries = attempt.kind === "jakim" ? 2 : 1;
    for (let attemptIdx = 0; attemptIdx < maxTries; attemptIdx++) {
      try {
        if (attempt.kind === "jakim") {
          const target = localDateInTz(ref, attempt.timezone);
          const t = await tryJakim(attempt.zone.code, target, signal);
          if (t) {
            officialAllFailed = false;
            const assignment = resolveJakimZoneDetailed(lat, lng);
            return {
              timings: t,
              timezone: attempt.timezone,
              date: target,
              authority: {
                kind: "official",
                label: "JAKIM e-Solat",
                sublabel: `zone ${attempt.zone.code}`,
              },
              fetchedAt: Date.now(),
              zoneAssignment: {
                method: "nearest-centroid",
                zone: attempt.zone,
                state: assignment.state,
                stateGuarded:
                  assignment.stateGuarded && assignment.zone?.code === attempt.zone.code,
              },
            };
          }
          break; // valid response but no matching row — don't retry
        } else if (attempt.kind === "muis") {
          const target = localDateInTz(ref, attempt.timezone);
          const t = await tryMuis(target, signal);
          if (t) {
            officialAllFailed = false;
            return {
              timings: t,
              timezone: attempt.timezone,
              date: target,
              authority: { kind: "official", label: "MUIS Singapore", sublabel: target },
              fetchedAt: Date.now(),
            };
          }
          break;
        } else if (attempt.kind === "diyanet") {
          const target = localDateInTz(ref, attempt.timezone);
          const t = await tryDiyanetMirror(attempt.district.id, target, signal);
          if (t)
            return {
              timings: t,
              timezone: attempt.timezone,
              date: target,
              authority: describeDiyanetAuthority(attempt.district),
              fetchedAt: Date.now(),
            };
          break;
        }
      } catch {
        // On the last try of a JAKIM attempt, fall through to next attempt
        // (or the AlAdhan fallback). Between tries, brief backoff.
        if (attempt.kind === "jakim" && attemptIdx < maxTries - 1) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
      }
    }
  }

  const method = plan.fallback ?? resolvePrayerMethod(lat, lng);
  const calc = await tryAladhan(lat, lng, ref, method, signal);
  if (!calc) throw new Error("Prayer-time service is unreachable.");
  return {
    ...calc,
    authority: { kind: "calculated", method },
    fetchedAt: Date.now(),
    ...(officialAllFailed ? { estimated: true } : {}),
  };
}
