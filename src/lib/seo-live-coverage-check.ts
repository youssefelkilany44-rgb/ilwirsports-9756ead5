/** Validates a fetched production SEO scan rather than trusting the HTTP 200 alone.
 * No mutation, secrets, remote calls or arbitrary user-defined URLs. */
export type LiveCoverageAssessment = {
  ok: boolean;
  scanned: number;
  passing: number;
  failedPaths: string[];
  error: string | null;
};

export function assessLiveCoverage(payload: unknown): LiveCoverageAssessment {
  const fail = (error: string): LiveCoverageAssessment =>
    ({ ok: false, scanned: 0, passing: 0, failedPaths: [], error });
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return fail("invalid_coverage_payload");
  }
  const value = payload as Record<string, unknown>;
  const count = value.count;
  const passing = value.passing;
  if (!Number.isSafeInteger(count) || !Number.isSafeInteger(passing)
    || (count as number) < 1 || (passing as number) < 0
    || (passing as number) > (count as number) || !Array.isArray(value.results)) {
    return fail("missing_or_inconsistent_counts");
  }
  if (value.results.length !== count) return fail("mismatched_result_rows");
  const failedPaths: string[] = [];
  let verifiedPasses = 0;
  for (const result of value.results) {
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      return fail("invalid_route_result");
    }
    const row = result as { path?: unknown; ok?: unknown };
    if (typeof row.path !== "string" || !row.path.startsWith("/") || row.path.length > 300
      || typeof row.ok !== "boolean") {
      return fail("invalid_route_result");
    }
    if (row.ok) verifiedPasses++;
    else failedPaths.push(row.path);
  }
  if (verifiedPasses !== passing) return fail("mismatched_pass_flags");
  return {
    ok: failedPaths.length === 0 && value.ok === true,
    scanned: count as number,
    passing: passing as number,
    failedPaths,
    error: failedPaths.length ? "failed_public_pages"
      : value.ok !== true ? "scan_did_not_report_success" : null,
  };
}
