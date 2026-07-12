/**
 * Batch 1D+ · Singapore official prayer times via MUIS.
 *
 * Symmetric integration to `getJakimOfficialTimes`. Calls a public MUIS
 * JSON endpoint and returns normalized timings for the caller-supplied
 * Asia/Singapore target date. Any upstream/parse failure returns
 * `{ ok:false }` so the caller falls back to the calculated reference.
 * We never fabricate timings.
 *
 * Note on the upstream endpoint: MUIS publishes prayer times on
 * https://www.muis.gov.sg/officeofthemufti/Prayer-Times which is backed by
 * a JSON API. Endpoint shapes can change; this function is defensive on
 * every field and treats any deviation as `ok:false` (calculated fallback).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { localDateInTz } from "@/lib/prayer-reference";

const Input = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

type OfficialResult =
  | {
      ok: true;
      source: "MUIS Singapore";
      timezone: "Asia/Singapore";
      date: string;
      timings: { Fajr: string; Dhuhr: string; Asr: string; Maghrib: string; Isha: string };
      fetchedAt: string;
    }
  | { ok: false; reason: string };

function toHHmm(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // MUIS commonly formats "05:44 AM" / "07:12 PM" or "05:44"; parse both.
  const ampm = v.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampm) {
    let h = Number(ampm[1]);
    const min = ampm[2];
    const suffix = ampm[3].toUpperCase();
    if (suffix === "PM" && h < 12) h += 12;
    if (suffix === "AM" && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${min}`;
  }
  const raw = v.match(/^(\d{2}):(\d{2})/);
  return raw ? `${raw[1]}:${raw[2]}` : null;
}

/**
 * Pick prayer values out of an unknown MUIS row shape. MUIS has published
 * multiple shapes over time; we look for known key spellings.
 */
export function extractMuisRow(row: any): {
  Fajr: string;
  Dhuhr: string;
  Asr: string;
  Maghrib: string;
  Isha: string;
} | null {
  if (!row || typeof row !== "object") return null;
  const g = (k: string[]): unknown => {
    for (const key of k) {
      if (row[key] != null) return row[key];
    }
    return null;
  };
  const fajr = toHHmm(g(["Subuh", "Fajr", "subuh", "fajr"]));
  const dhuhr = toHHmm(g(["Zohor", "Dhuhr", "zohor", "dhuhr"]));
  const asr = toHHmm(g(["Asar", "Asr", "asar", "asr"]));
  const maghrib = toHHmm(g(["Maghrib", "maghrib"]));
  const isha = toHHmm(g(["Isyak", "Isha", "isyak", "isha"]));
  if (!fajr || !dhuhr || !asr || !maghrib || !isha) return null;
  return { Fajr: fajr, Dhuhr: dhuhr, Asr: asr, Maghrib: maghrib, Isha: isha };
}

export const getMuisOfficialTimes = createServerFn({ method: "GET" })
  .inputValidator((data) => Input.parse(data))
  .handler(async ({ data }): Promise<OfficialResult> => {
    const target = data.date ?? localDateInTz(new Date(), "Asia/Singapore");
    const [y, m, d] = target.split("-");
    const ddmmyyyy = `${d}-${m}-${y}`;
    const url = `https://www.muis.gov.sg/api/PrayerTime/GetPrayerTimeByDate?date=${ddmmyyyy}`;
    let json: any;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      const r = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
      clearTimeout(t);
      if (!r.ok) return { ok: false, reason: `upstream_${r.status}` };
      json = await r.json();
    } catch (e: any) {
      return { ok: false, reason: e?.name === "AbortError" ? "timeout" : "network_error" };
    }
    const row = Array.isArray(json) ? json[0] : (json?.data ?? json);
    const timings = extractMuisRow(row);
    if (!timings) return { ok: false, reason: "unrecognized_shape" };
    return {
      ok: true,
      source: "MUIS Singapore",
      timezone: "Asia/Singapore",
      date: target,
      timings,
      fetchedAt: new Date().toISOString(),
    };
  });
