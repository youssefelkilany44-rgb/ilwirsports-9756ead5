/**
 * Spec 024 US3 (T027, FR-020, FR-021, FR-022): stage 5, disputes. A captain who disputed a sheet is
 * resolved here by staff: uphold the submitted sheet, amend it, or void the match. Each decision needs a
 * reason of at least 8 characters and goes through league_staff_decide_sheet (T029). The queue and the
 * decision panel are shared with ResultsReview.
 */
import { SheetQueue } from "./ResultsReview";

export function Disputes({ leagueId }: { leagueId: string }) {
  return <SheetQueue leagueId={leagueId} mode="disputes" />;
}
