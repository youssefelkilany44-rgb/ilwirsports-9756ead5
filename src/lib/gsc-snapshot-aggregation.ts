/** Google Search Analytics response guards for a daily, read-only GSC snapshot.
 * Search Console omits rows on a successful zero-result query; a failed or
 * malformed response must never become a synthetic zero-traffic day.
 */
export type GscMetricRow = {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type GscTotals = {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

/** A valid HTTP200 response with omitted rows is a real empty observation. */
export function readGscMetricRows(payload: unknown, dimension: "property" | "page" | "date"): GscMetricRow[] | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const body = payload as Record<string, unknown>;
  if (body.rows === undefined) return [];
  if (!Array.isArray(body.rows)) return null;
  const rows: GscMetricRow[] = [];
  for (const entry of body.rows) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const row = entry as Record<string, unknown>;
    if (!Number.isFinite(row.clicks) || (row.clicks as number) < 0
        || !Number.isFinite(row.impressions) || (row.impressions as number) < 0
        || !Number.isFinite(row.ctr) || (row.ctr as number) < 0 || (row.ctr as number) > 1
        || !Number.isFinite(row.position) || (row.position as number) < 0) return null;
    const keys = row.keys === undefined && dimension === "property" ? [] : row.keys;
    if (!Array.isArray(keys) || !keys.every((key) => typeof key === "string")) return null;
    if (dimension === "property" && keys.length !== 0) return null;
    if (dimension === "page" && (keys.length !== 1 ||
      !/^https:\/\/ilwirsports\.app(?:\/|$)/i.test(keys[0] as string))) return null;
    if (dimension === "date" && (keys.length !== 1 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(keys[0] as string) ||
      Number.isNaN(Date.parse(`${keys[0]}T00:00:00Z`)) ||
      new Date(`${keys[0]}T00:00:00Z`).toISOString().slice(0, 10) !== keys[0])) return null;
    rows.push({
      keys,
      clicks: row.clicks as number,
      impressions: row.impressions as number,
      ctr: row.ctr as number,
      position: row.position as number,
    });
  }
  // Omitting "dimensions" makes a property-total query; it must yield one
  // aggregate or no rows. Multiple rows here mean a response mismatch.
  if (dimension === "property" && rows.length > 1) return null;
  return rows;
}

/** Property totals are authoritative. Do not add limited page rows together. */
export function propertyTotals(rows: GscMetricRow[]): GscTotals {
  const item = rows[0];
  if (!item) return { clicks: 0, impressions: 0, ctr: 0, position: 0 };
  return {
    clicks: item.clicks,
    impressions: item.impressions,
    ctr: item.impressions > 0 ? item.clicks / item.impressions : 0,
    position: item.impressions > 0 ? item.position : 0,
  };
}

/** Search Analytics days are in Pacific Time, including DST transitions. */
export function gscPacificDay(now: Date, daysAgo: number): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const numberPart = (type: "year" | "month" | "day") =>
    Number(parts.find((part) => part.type === type)?.value);
  return new Date(Date.UTC(
    numberPart("year"), numberPart("month") - 1, numberPart("day") - daysAgo,
  )).toISOString().slice(0, 10);
}

/** Only a Google-confirmed finalized day with impressions is a usable traffic snapshot. */
export function latestObservedGscDate(rows: GscMetricRow[], latestAllowed: string): string | null {
  const observed = rows
    .filter((row) => row.impressions > 0 && row.keys.length === 1 && row.keys[0] <= latestAllowed)
    .map((row) => row.keys[0])
    .sort();
  return observed.at(-1) ?? null;
}
