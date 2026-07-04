/**
 * Batch 1D · Malaysia official prayer times via JAKIM e-Solat.
 *
 * Public server function (no auth) that calls the JAKIM e-Solat public
 * `takwimsolat` endpoint for a given zone code and returns today's timings.
 *
 * Contract:
 * - Input: JAKIM zone code (e.g. "WLY01"). Caller must resolve the zone
 *   via `resolveJakimZone(lat,lng)`; this function does not guess.
 * - Output on success: normalized {Fajr, Dhuhr, Asr, Maghrib, Isha} strings
 *   (HH:mm, 24h, venue-local Asia/Kuala_Lumpur), plus zone code + source
 *   label + timestamp. Callers may present this as "JAKIM · zone <CODE>".
 * - Output on failure: `{ ok: false }` — callers MUST fall back to the
 *   calculated reference. We do not fabricate timings, ever.
 *
 * Notes:
 * - Called server-side because the gov endpoint often blocks browser CORS.
 * - We never scrape HTML; only the documented JSON `esolatApi/takwimsolat`
 *   response is parsed.
 * - Timezone is always `Asia/Kuala_Lumpur` per JAKIM.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const ZoneInput = z.object({ zone: z.string().regex(/^[A-Z]{3}\d{2}$/) });

type OfficialResult =
  | {
      ok: true;
      source: "JAKIM e-Solat";
      zone: string;
      timezone: "Asia/Kuala_Lumpur";
      date: string; // YYYY-MM-DD (server-reported)
      timings: { Fajr: string; Dhuhr: string; Asr: string; Maghrib: string; Isha: string };
      fetchedAt: string; // ISO
    }
  | { ok: false; reason: string };

function toHHmm(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // e-Solat returns "05:53:00" style; take HH:mm.
  const m = v.match(/^(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : null;
}

export const getJakimOfficialTimes = createServerFn({ method: "GET" })
  .inputValidator((data) => ZoneInput.parse(data))
  .handler(async ({ data }): Promise<OfficialResult> => {
    const url = `https://www.e-solat.gov.my/index.php?r=esolatApi/takwimsolat&period=today&zone=${encodeURIComponent(data.zone)}`;
    let json: any;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      const r = await fetch(url, {
        signal: ctrl.signal,
        headers: { accept: "application/json" },
      });
      clearTimeout(t);
      if (!r.ok) return { ok: false, reason: `upstream_${r.status}` };
      json = await r.json();
    } catch (e: any) {
      return { ok: false, reason: e?.name === "AbortError" ? "timeout" : "network_error" };
    }

    if (json?.status !== "OK!") return { ok: false, reason: "upstream_not_ok" };
    const row = Array.isArray(json?.prayerTime) ? json.prayerTime[0] : null;
    if (!row) return { ok: false, reason: "empty_prayer_time" };

    const fajr = toHHmm(row.fajr);
    const dhuhr = toHHmm(row.dhuhr);
    const asr = toHHmm(row.asr);
    const maghrib = toHHmm(row.maghrib);
    const isha = toHHmm(row.isha);
    if (!fajr || !dhuhr || !asr || !maghrib || !isha) {
      return { ok: false, reason: "malformed_row" };
    }

    return {
      ok: true,
      source: "JAKIM e-Solat",
      zone: data.zone,
      timezone: "Asia/Kuala_Lumpur",
      date: typeof row.date === "string" ? row.date : "",
      timings: { Fajr: fajr, Dhuhr: dhuhr, Asr: asr, Maghrib: maghrib, Isha: isha },
      fetchedAt: new Date().toISOString(),
    };
  });
