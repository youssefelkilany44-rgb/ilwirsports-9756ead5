/**
 * 026 T044 — the sporting snapshot strip on the Profile card.
 *
 * Renders one honest line per state. The card is the only host, so this never
 * returns a blank block that could read as "still loading forever":
 *
 *   none      → "no snapshot yet" (generation is owner-gated)
 *   ok        → the headline, plus the focus line if present
 *   stale     → the headline with an explicit age label
 *   malformed → "couldn't be read", not a guess
 *
 * It renders nothing while the query is in flight, because the card already
 * has its own content — a skeleton here would compete with it.
 */
import { Sparkles } from "lucide-react";
import type { SnapshotView } from "@/lib/companion-snapshot";

export function CompanionSnapshotNote({
  view,
  loading,
}: {
  view: SnapshotView | undefined;
  loading: boolean;
}) {
  if (loading || !view) return null;

  if (view.state === "none") {
    return (
      <p data-testid="companion-snapshot-none" className="mt-2 px-1 text-[11px] text-mist/80">
        No coaching snapshot yet — it appears once ILWIR has enough training history.
      </p>
    );
  }

  if (view.state === "malformed") {
    return (
      <p data-testid="companion-snapshot-malformed" className="mt-2 px-1 text-[11px] text-mist/80">
        Your coaching snapshot couldn&apos;t be read this time. Nothing else is affected.
      </p>
    );
  }

  const headline = view.data.headline ?? view.data.summary;
  if (!headline) return null;
  const focus = view.data.focus ?? view.data.next_action;

  return (
    <div
      data-testid="companion-snapshot"
      data-snapshot-state={view.state}
      className="mt-3 rounded-2xl border border-emerald-glow/25 bg-emerald-core/[0.06] px-3 py-2"
    >
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
        <Sparkles className="h-3 w-3" aria-hidden />
        Training snapshot
        {view.state === "stale" ? (
          <span className="font-medium normal-case tracking-normal text-mist">
            · {view.ageDays} days old
          </span>
        ) : null}
      </p>
      <p className="mt-1 text-[12px] font-semibold text-pearl">{headline}</p>
      {focus ? <p className="mt-0.5 text-[11px] text-mist">{focus}</p> : null}
    </div>
  );
}
