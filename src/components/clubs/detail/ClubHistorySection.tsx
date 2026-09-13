import { Trophy } from "lucide-react";
import { SectionStateView } from "./SectionStateView";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";

export interface ClubHonourItem {
  id: string;
  kind: string;
  awarded_at: string;
  season_id?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface ClubHistorySectionProps {
  honours?: ClubHonourItem[];
  state: SectionState;
  reason?: UnavailableReason;
  onRetry?: () => void;
}

function humanizeKind(kind: string): string {
  return kind
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function awardYear(awardedAt: string): string {
  const d = new Date(awardedAt);
  const y = d.getFullYear();
  return Number.isNaN(y) ? awardedAt : String(y);
}

/**
 * Section 15 — Club history & honours.
 * Renders official honours only; never dumps raw metadata JSON.
 */
export function ClubHistorySection({
  honours,
  state,
  reason,
  onRetry,
}: ClubHistorySectionProps) {
  return (
    <SectionStateView
      title="Club history & honours"
      state={state}
      reason={reason}
      emptyTitle="No official honours recorded yet"
      emptyDescription="Completed seasons and tournament results will appear here."
      emptyIcon={Trophy}
      onRetry={onRetry}
    >
      <div className="space-y-2">
        {!honours || honours.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/30 p-4 text-center text-xs text-mist">
            No official honours recorded yet.
          </div>
        ) : (
          <ul className="space-y-2">
            {honours.map((h) => (
              <li
                key={h.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/10 text-gold">
                    <Trophy className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold text-pearl">
                      {humanizeKind(h.kind)}
                    </p>
                    {h.season_id ? (
                      <p className="mt-0.5 truncate text-[11px] text-mist">
                        Season {h.season_id.slice(0, 8)}
                      </p>
                    ) : null}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-pearl/5 px-2.5 py-1 text-[11px] font-bold text-pearl/80">
                  {awardYear(h.awarded_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionStateView>
  );
}
