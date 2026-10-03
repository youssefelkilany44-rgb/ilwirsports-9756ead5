import { createFileRoute, Link } from "@tanstack/react-router";
import { useSignInSearch } from "@/components/auth/SignInToContinue";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useAuthReady } from "@/hooks/use-user-id";
import { listMyFlexMatchScanAudit } from "@/lib/flex-leagues.functions";
import {
  ArrowLeft,
  Loader2,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Download,
  ArrowUpDown,
} from "lucide-react";

export const Route = createFileRoute("/match/$matchId/scan-audit")({
  head: () => ({ meta: [{ title: "My Scan History · ILWIR" }] }),
  component: ScanAuditPage,
});

const OUTCOMES = [
  "all",
  "scan_recorded",
  "already_scanned",
  "needs_review",
  "invalid_code",
  "flex_scan_already_consumed",
  "flex_scan_rate_limited",
  "invalid_qr_token",
  "qr_token_expired",
  "rate_limited",
  "not_participant",
  "match_not_ready",
  "match_not_found",
] as const;

function outcomeBadge(o: string) {
  if (o === "scan_recorded")
    return {
      c: "text-emerald-glow border-emerald-core/40 bg-emerald-core/10",
      icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
    };
  if (o === "already_scanned")
    return {
      c: "text-mist border-border bg-card/60",
      icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
    };
  if (o === "rate_limited" || o === "qr_token_expired" || o === "needs_review" || o === "flex_scan_rate_limited")
    return {
      c: "text-amber-300 border-amber-500/40 bg-amber-500/10",
      icon: <Clock className="h-3.5 w-3.5" aria-hidden="true" />,
    };
  return {
    c: "text-rose-300 border-rose-500/40 bg-rose-500/10",
    icon: <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />,
  };
}

function toCsv(rows: any[]): string {
  const cols = ["created_at", "outcome", "side", "id"];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return (
    [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n") + "\n"
  );
}

function ScanAuditPage() {
  const signInSearch = useSignInSearch();
  const { matchId } = Route.useParams();
  const { user, isReady } = useAuthReady();
  const fn = useServerFn(listMyFlexMatchScanAudit);
  const [filter, setFilter] = useState<(typeof OUTCOMES)[number]>("all");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");

  const { data, isLoading, error } = useQuery({
    queryKey: ["my-scan-audit", matchId],
    queryFn: () => fn({ data: { match_id: matchId } }),
    enabled: !!matchId && !!user,
  });

  const rows = useMemo(() => {
    const all = (data?.rows ?? []) as any[];
    const filtered = filter === "all" ? all : all.filter((r) => r.outcome === filter);
    return [...filtered].sort((a, b) => {
      const av = new Date(a.created_at).getTime();
      const bv = new Date(b.created_at).getTime();
      return sortDir === "asc" ? av - bv : bv - av;
    });
  }, [data, filter, sortDir]);

  const handleExport = () => {
    const csv = toCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `scan-audit-${matchId}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (!isReady)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-glow" />
      </div>
    );
  if (!user)
    return (
      <div className="grid min-h-screen place-items-center bg-background px-6 text-center">
        <div>
          <ShieldCheck className="mx-auto mb-4 h-12 w-12 text-emerald-glow" />
          <h1 className="font-display text-xl font-bold text-pearl">
            Sign in to view your scan history
          </h1>
          <Link
            to="/login"
            search={signInSearch}
            className="mt-4 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-2.5 text-sm font-bold text-onyx"
          >
            Sign in
          </Link>
        </div>
      </div>
    );

  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <Link
        to="/compete"
        className="mb-6 inline-flex items-center gap-1.5 text-[11px] text-mist hover:text-pearl"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Compete
      </Link>
      <h1 className="font-display text-2xl font-black text-pearl">My Scan History</h1>
      <p className="mt-1 text-sm text-mist/80">
        All recorded scan attempts for this match. Use this for dispute debugging.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="outcome-filter">
          Filter by outcome
        </label>
        <select
          id="outcome-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value as any)}
          className="rounded-full border border-border bg-card/60 px-3 py-1.5 text-[11px] font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
        >
          {OUTCOMES.map((o) => (
            <option key={o} value={o}>
              {o === "all" ? "All outcomes" : o}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-3 py-1.5 text-[11px] font-semibold text-pearl hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          aria-label={`Sort by timestamp ${sortDir === "desc" ? "descending" : "ascending"}`}
        >
          <ArrowUpDown className="h-3 w-3" aria-hidden="true" />{" "}
          {sortDir === "desc" ? "Newest first" : "Oldest first"}
        </button>
        <button
          type="button"
          onClick={handleExport}
          disabled={!rows.length}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-3 py-1.5 text-[11px] font-bold text-onyx disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          aria-label="Export scan history as CSV"
        >
          <Download className="h-3 w-3" aria-hidden="true" /> Export CSV
        </button>
      </div>

      <div className="mt-4 space-y-2">
        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-glow" />
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
            {(error as any)?.message ?? "Failed to load history"}
          </div>
        ) : !rows.length ? (
          <div className="rounded-2xl border border-border bg-card/60 p-6 text-center text-sm text-mist">
            No scan attempts match this filter.
          </div>
        ) : (
          rows.map((r: any) => {
            const b = outcomeBadge(r.outcome);
            return (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-xl border border-border bg-card/60 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${b.c}`}
                  >
                    {b.icon}
                    {r.outcome}
                  </div>
                  <span className="text-[11px] uppercase tracking-wider text-mist">
                    side {r.side}
                  </span>
                </div>
                <time className="text-[11px] text-mist" dateTime={r.created_at}>
                  {new Date(r.created_at).toLocaleString()}
                </time>
              </div>
            );
          })
        )}
      </div>
    </main>
  );
}
