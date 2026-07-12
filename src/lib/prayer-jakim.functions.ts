/**
 * Batch 1D+ · Malaysia official prayer times via JAKIM e-Solat.
 *
 * Public server function that calls the JAKIM e-Solat public
 * `takwimsolat` endpoint and returns timings for a caller-supplied
 * Asia/Kuala_Lumpur target date (YYYY-MM-DD). Sessions that cross local
 * midnight can call this twice (for both dates) rather than reusing today.
 *
 * Contract:
 * - Input: `{ zone: JAKIM zone code, date: YYYY-MM-DD in Asia/KL }`.
 *   `date` is optional; when omitted we resolve to today in Asia/KL.
 * - Strategy: fetch `period=week` (7 rows starting today MYT) and pick the
 *   row whose parsed date matches the target date. Fall back to `ok:false`
 *   when target is outside the returned window or parsing fails — callers
 *   MUST then use the calculated reference.
 * - We do not scrape HTML. We do not fabricate timings.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { chooseJakimPeriod, localDateInTz, selectJakimRowForDate } from "@/lib/prayer-reference";

const Input = z.object({
  zone: z.string().regex(/^[A-Z]{3}\d{2}$/),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

type OfficialResult =
  | {
      ok: true;
      source: "JAKIM e-Solat";
      zone: string;
      timezone: "Asia/Kuala_Lumpur";
      date: string; // YYYY-MM-DD Asia/KL
      timings: { Fajr: string; Dhuhr: string; Asr: string; Maghrib: string; Isha: string };
      fetchedAt: string;
    }
  | { ok: false; reason: string };

function toHHmm(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.match(/^(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : null;
}

export const getJakimOfficialTimes = createServerFn({ method: "GET" })
  .inputValidator((data) => Input.parse(data))
  .handler(async ({ data }): Promise<OfficialResult> => {
    const todayKl = localDateInTz(new Date(), "Asia/Kuala_Lumpur");
    const target = data.date ?? todayKl;
    // period=week covers today..today+6; for far-future sessions use month
    // so the target date can still land in the returned window.
    const period = chooseJakimPeriod(todayKl, target);
    const url = `https://www.e-solat.gov.my/index.php?r=esolatApi/takwimsolat&period=${period}&zone=${encodeURIComponent(data.zone)}`;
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
    if (json?.status !== "OK!") return { ok: false, reason: "upstream_not_ok" };
    const rows = Array.isArray(json?.prayerTime) ? json.prayerTime : null;
    const row = selectJakimRowForDate<any>(rows, target);
    if (!row) return { ok: false, reason: "target_date_not_in_window" };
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
      date: target,
      timings: { Fajr: fajr, Dhuhr: dhuhr, Asr: asr, Maghrib: maghrib, Isha: isha },
      fetchedAt: new Date().toISOString(),
    };
  });
