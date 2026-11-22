/**
 * Pure helpers for /play sponsor ordering.
 * Extracted so unit tests can lock the contract before e2e.
 */

export type PlaySponsorLike = {
  id: string;
  name: string;
  play_page_order: number;
  show_on_play_page?: boolean;
  active?: boolean;
};

/**
 * Filter sponsors for the /play page: active + show_on_play_page,
 * then ordered by play_page_order ascending. Stable on ties via id.
 */
export function filterAndSortPlaySponsors<T extends PlaySponsorLike>(
  rows: readonly T[] | null | undefined,
): T[] {
  if (!rows || !Array.isArray(rows)) return [];
  return rows
    .filter(
      (r) =>
        (r.active === undefined || r.active === true) &&
        (r.show_on_play_page === undefined || r.show_on_play_page === true),
    )
    .slice()
    .sort((a, b) => {
      const ao = Number.isFinite(a.play_page_order) ? a.play_page_order : 999;
      const bo = Number.isFinite(b.play_page_order) ? b.play_page_order : 999;
      if (ao !== bo) return ao - bo;
      return a.id.localeCompare(b.id);
    });
}
