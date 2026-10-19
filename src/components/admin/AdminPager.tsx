/**
 * 021 T030 / FR-016 — the pager for an admin list. The label and the window come from the same numbers the server
 * returned (`admin-page-window.ts`), so the count and the rows always describe one query.
 */
import { showingLabel } from "@/lib/admin-page-window";

export function AdminPager({
  offset,
  limit,
  total,
  rowCount,
  onPage,
}: {
  offset: number;
  limit: number;
  total: number;
  rowCount: number;
  onPage: (offset: number) => void;
}) {
  const hasPrevious = offset > 0;
  const hasNext = offset + rowCount < total;
  return (
    <nav
      aria-label="List pages"
      className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground"
    >
      <p role="status">{showingLabel({ offset, rowCount, total })}</p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!hasPrevious}
          onClick={() => onPage(Math.max(0, offset - limit))}
          className="rounded-lg border border-border bg-black/20 px-3 py-2 text-foreground hover:bg-black/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={!hasNext}
          onClick={() => onPage(offset + limit)}
          className="rounded-lg border border-border bg-black/20 px-3 py-2 text-foreground hover:bg-black/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </nav>
  );
}
