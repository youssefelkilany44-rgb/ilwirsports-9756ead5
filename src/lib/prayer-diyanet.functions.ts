/**
 * Batch 1E · Turkey official prayer times via Diyanet İşleri Başkanlığı.
 *
 * Symmetric integration to `getJakimOfficialTimes` / `getMuisOfficialTimes`.
 * Calls the Diyanet ezanvakti public JSON endpoint
 * (https://ezanvakti.emushaf.net/vakitler/{ilceId}) which returns ~one month
 * of daily rows, and picks the row matching the caller-supplied
 * Asia/Istanbul target date. Any upstream / parse / window failure returns
 * `{ ok:false }` so the caller falls back to the calculated reference. We
 * never fabricate timings.
 *
 * Diyanet row shape (relevant fields):
 *   { MiladiTarihKisa: "15.06.2025", Imsak, Ogle, Ikindi, Aksam, Yatsi }
 * Times are HH:mm strings already normalized to Asia/Istanbul.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Input = z.object({
  districtId: z.string().regex(/^\d+$/),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

type OfficialResult =
  | {
      ok: true;
      /**
       * The ezanvakti.emushaf.net endpoint is a third-party mirror of
       * Diyanet data, NOT the official Diyanet API. Callers MUST render
       * this as a calculation reference ("Calculation reference · Diyanet
       * method"), never as "official Diyanet".
       */
      source: "Diyanet (third-party mirror)";
      districtId: string;
      timezone: "Europe/Istanbul";
      date: string; // YYYY-MM-DD Europe/Istanbul
      timings: { Fajr: string; Dhuhr: string; Asr: string; Maghrib: string; Isha: string };
      fetchedAt: string;
    }
  | { ok: false; reason: string };

function toHHmm(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.match(/^(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : null;
}

/** Parse "15.06.2025" → "2025-06-15"; returns null when malformed. */
export function parseDiyanetRowDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Pure row picker — safe to unit-test. */
export function selectDiyanetRowForDate<T extends { MiladiTarihKisa?: unknown }>(
  rows: readonly T[] | null | undefined,
  targetYmd: string,
): T | null {
  if (!rows || rows.length === 0) return null;
  for (const row of rows) {
    if (parseDiyanetRowDate(row?.MiladiTarihKisa) === targetYmd) return row;
  }
  return null;
}

/** Map a Diyanet row to normalized timings; returns null on missing fields. */
export function extractDiyanetRow(row: any): {
  Fajr: string;
  Dhuhr: string;
  Asr: string;
  Maghrib: string;
  Isha: string;
} | null {
  if (!row || typeof row !== "object") return null;
  const fajr = toHHmm(row.Imsak);
  const dhuhr = toHHmm(row.Ogle);
  const asr = toHHmm(row.Ikindi);
  const maghrib = toHHmm(row.Aksam);
  const isha = toHHmm(row.Yatsi);
  if (!fajr || !dhuhr || !asr || !maghrib || !isha) return null;
  return { Fajr: fajr, Dhuhr: dhuhr, Asr: asr, Maghrib: maghrib, Isha: isha };
}

export const getDiyanetOfficialTimes = createServerFn({ method: "GET" })
  .inputValidator((data) => Input.parse(data))
  .handler(async ({ data }): Promise<OfficialResult> => {
    const url = `https://ezanvakti.emushaf.net/vakitler/${encodeURIComponent(data.districtId)}`;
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
    const rows = Array.isArray(json) ? json : null;
    const row = selectDiyanetRowForDate<any>(rows, data.date);
    if (!row) return { ok: false, reason: "target_date_not_in_window" };
    const timings = extractDiyanetRow(row);
    if (!timings) return { ok: false, reason: "malformed_row" };
    return {
      ok: true,
      source: "Diyanet (third-party mirror)",
      districtId: data.districtId,
      timezone: "Europe/Istanbul",
      date: data.date,
      timings,
      fetchedAt: new Date().toISOString(),
    };
  });
