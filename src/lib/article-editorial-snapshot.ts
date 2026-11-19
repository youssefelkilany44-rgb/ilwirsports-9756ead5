/**
 * Spec036 R217: source-verified, non-identifying article information gain.
 * The writer never invents a venue, booking, price or city count. Snapshot
 * timestamps and filters are disclosed; an archived snapshot is NOT live stock.
 */
export type EditorialSessionSnapshot = {
  sport: string;
  observedAt: string;
  publicUpcoming: number;
  cities: ReadonlyArray<{ city: string; count: number }>;
};

function cleanCity(value: unknown): string {
  if (typeof value !== "string") return "Unspecified city";
  const name = value.trim().replace(/[^\p{L}\p{N} .,'-]/gu, "").slice(0, 70);
  return name || "Unspecified city";
}

/** Pure, deterministic aggregation. Only public-eligible rows may be passed. */
export function summarizeEditorialSessionSnapshot(
  sport: string,
  observedAt: string,
  cities: readonly unknown[],
): EditorialSessionSnapshot {
  const map = new Map<string, number>();
  for (const city of cities) {
    const safe = cleanCity(city);
    map.set(safe, (map.get(safe) ?? 0) + 1);
  }
  const all = [...map].map(([city, count]) => ({ city, count }))
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
  const visible = all.slice(0, 8);
  const remainder = all.slice(8).reduce((sum, row) => sum + row.count, 0);
  if (remainder) visible.push({ city: "Other listed cities", count: remainder });
  return { sport, observedAt, publicUpcoming: cities.length, cities: visible };
}

export function editorialSnapshotMarkdown(snapshot: EditorialSessionSnapshot): string {
  const time = new Date(snapshot.observedAt);
  if (!Number.isFinite(time.getTime())) throw new Error("Editorial evidence timestamp invalid");
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "long", year: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  }).format(time);
  const rows = snapshot.cities.length
    ? snapshot.cities.map(row => `| ${row.city} | ${row.count} |`)
    : ["| No public upcoming sessions listed in this snapshot | 0 |"];
  return [
    "## ILWIR public sessions — verified snapshot",
    `As checked on **${when} MYT**, ILWIR SPORTS had **${snapshot.publicUpcoming}** future, publicly listed, scheduled **${snapshot.sport}** session(s) in its database. This timestamped count is not a promise of availability, empty seats, prices or future inventory.`,
    [
      "| City recorded for the session | Future public scheduled sessions |",
      "| --- | ---: |",
      ...rows,
    ].join("\n"),
    "Source: ILWIR SPORTS production session records, restricted to public visibility, scheduled status and a future start time. Private, cancelled and historical sessions are excluded.",
    "For live details and actual join eligibility, [browse current sessions](/sessions). A booking is only confirmed through the session's own joining and payment flow.",
  ].join("\n\n");
}
