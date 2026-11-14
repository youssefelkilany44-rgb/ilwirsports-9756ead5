/**
 * R85: Distinguish last SAVED GSC row from the last day with OBSERVED traffic.
 * Legacy cron snapshots before finalized-day discovery may contain 0/0 on
 * dates Google had not finalized yet. Do not delete or silently rewrite those
 * rows; a zero-only row isn't evidence that a day's genuine traffic was zero.
 */
export type GscSnapshotEvidenceRow = {
  captured_for: string;
  clicks: number | null;
  impressions: number | null;
  source?: string | null;
};
export type GscSnapshotEvidence = {
  observed: GscSnapshotEvidenceRow | null;
  latestSavedFor: string | null;
  newerZeroOnlyRows: number;
  observationBasis: "nonzero_impressions" | "none";
};

export function summarizeGscSnapshotEvidence(
  rows: readonly GscSnapshotEvidenceRow[],
): GscSnapshotEvidence {
  const valid = rows.filter((r) =>
    /^\d{4}-\d{2}-\d{2}$/.test(r.captured_for) &&
    Number.isFinite(Number(r.impressions)) &&
    Number(r.impressions) >= 0 &&
    Number.isFinite(Number(r.clicks)) &&
    Number(r.clicks) >= 0,
  ).sort((a,b) => b.captured_for.localeCompare(a.captured_for));
  const observed = valid.find((r) => Number(r.impressions) > 0) ?? null;
  return {
    observed,
    latestSavedFor: valid[0]?.captured_for ?? null,
    newerZeroOnlyRows: valid.filter((r) =>
      Number(r.impressions) === 0 &&
      (!observed || r.captured_for > observed.captured_for)
    ).length,
    observationBasis: observed ? "nonzero_impressions" : "none",
  };
}
