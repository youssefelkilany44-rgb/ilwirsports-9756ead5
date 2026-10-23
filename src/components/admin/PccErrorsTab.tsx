/**
 * Player Command Sheet — Errors panel (022 / lane DX / T151, FR-077).
 *
 * "This member hit N errors today", with the readable causes. No PII, no
 * stack — and the server function returns only allowlisted source labels,
 * exact safe messages and static route roots. Unknown client text is replaced
 * with generic labels before it reaches this component. `client_error_occurrences`
 * has no stack column at all. See the server function for why it reads
 * occurrences rather than `client_errors`.
 *
 * The count is a FLOOR, not a truth. The legacy `report_client_error`
 * fallback, the anonymous `/api/public/log-error` path, and
 * `prune_client_error_occurrences` all leave no occurrence row behind. The
 * empty state says so in words, because a green zero on a member's profile
 * is exactly the kind of confident wrong number that gets a real report
 * dismissed.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, BugPlay, ExternalLink, Info } from "lucide-react";
import { getPlayerErrorSummary } from "@/lib/admin-player-errors.functions";

function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
}

export function PccErrorsTab({ userId }: { userId: string }) {
  const fn = useServerFn(getPlayerErrorSummary);
  const q = useQuery({
    queryKey: ["pcc-errors", userId],
    queryFn: () => fn({ data: { userId } }),
    retry: false,
  });

  if (q.isLoading) {
    return (
      <div className="py-6 text-center text-xs text-emerald-200/50">Loading this member’s errors…</div>
    );
  }
  if (q.isError) {
    return (
      <div className="rounded border border-red-900/40 bg-red-950/30 p-3 text-xs text-red-200">
        Could not load errors. Please retry.
      </div>
    );
  }

  const d = q.data!;

  return (
    <div className="mt-4 space-y-3">
      {/* The headline the task asks for. The window is stated so a stale
          "today" is never read as a live figure. */}
      <div className="rounded-md border border-emerald-900/40 bg-emerald-950/30 p-3 text-xs">
        <div className="mb-1 font-semibold uppercase tracking-wide text-emerald-200/60">
          Errors today (UTC)
        </div>
        <div className="flex items-baseline gap-2">
          <span className="font-display text-3xl font-bold text-emerald-100">
            {d.totalToday}
          </span>
          <span className="text-emerald-200/70">
            {d.totalToday === 1 ? "occurrence" : "occurrences"} across{" "}
            {d.distinctCauses === 1 ? "1 cause" : `${d.distinctCauses} causes`}
          </span>
        </div>
        {d.capped && (
          <div className="mt-2 flex items-center gap-1 rounded border border-amber-900/50 bg-amber-950/30 p-2 text-[11px] text-amber-100/90">
            <AlertTriangle className="h-3 w-3" />
            More rows existed than this panel pulls, so {d.totalToday} is a floor, not the day’s
            total. Use the canonical workflow below for the full set.
          </div>
        )}
      </div>

      {/* Readable causes. */}
      {d.causes.length === 0 ? (
        <div className="rounded-md border border-emerald-900/40 bg-emerald-950/20 p-3 text-xs text-emerald-200/70">
          <div className="mb-1 flex items-center gap-1 font-semibold text-emerald-200/60">
            <Info className="h-3 w-3" /> No rows for this member today
          </div>
          That is <strong>NOT proof</strong> the player never hit an error. This panel counts
          occurrences written by the current reporter; the legacy fallback, anonymous (pre-login)
          reports and pruned rows leave nothing here. Treat it as a floor, and check the canonical
          workflow below before closing a report as “not reproducible”.
        </div>
      ) : (
        <div className="rounded-md border border-emerald-900/40 bg-emerald-950/30 p-3 text-xs">
          <div className="mb-2 font-semibold uppercase tracking-wide text-emerald-200/60">
            Causes (busiest first)
          </div>
          <ul className="space-y-2">
            {d.causes.map((c) => (
              <li
                key={`${c.source}::${c.message}`}
                className="rounded border border-emerald-900/30 bg-emerald-950/20 p-2"
              >
                <div className="flex items-center gap-2">
                  <span className="rounded bg-emerald-900/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-200">
                    {c.source}
                  </span>
                  <span className="text-emerald-200/70">×{c.count}</span>
                  <span className="ml-auto text-[11px] text-emerald-200/50">
                    last {fmtTime(c.last_seen_at)}
                  </span>
                </div>
                <div className="mt-1 break-words text-emerald-100/90">{c.message || "(no message)"}</div>
                {c.route && (
                  <div className="mt-0.5 font-mono text-[11px] text-emerald-200/50">{c.route}</div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* One source of truth for triage stays /admin/errors. */}
      <div className="rounded-md border border-emerald-900/30 bg-emerald-950/20 p-3 text-xs">
        <div className="mb-1 flex items-center gap-1 font-semibold uppercase tracking-wide text-emerald-200/60">
          <BugPlay className="h-3 w-3" /> Full triage
        </div>
        <p className="mb-2 text-emerald-200/70">
          Stacks, raw context and the full window live in the canonical error workflow. This panel
          deliberately does not inline them.
        </p>
        <Link
          to={"/admin/errors" as any}
          search={{ userId } as any}
          className="inline-flex items-center gap-1 rounded border border-border bg-card px-3 py-2 text-sm text-foreground hover:bg-emerald-900/40"
        >
          Open this member’s errors in the canonical workflow{" "}
          <ExternalLink className="h-3 w-3" />
        </Link>
      </div>

      <div className="rounded-md border border-emerald-900/30 bg-emerald-950/20 p-2 text-[11px] text-emerald-200/60">
        Source: <code>client_error_occurrences</code> filtered to this member, today (UTC). Only
        allowlisted cause labels and static route roots reach this panel.
      </div>
    </div>
  );
}
