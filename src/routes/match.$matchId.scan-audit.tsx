import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useAuthReady } from "@/hooks/use-user-id";
import { listMyFlexMatchScanAudit } from "@/lib/flex-leagues.functions";
import { ArrowLeft, Loader2, ShieldCheck, CheckCircle2, AlertTriangle, Clock } from "lucide-react";

export const Route = createFileRoute("/match/$matchId/scan-audit")({
  head: () => ({ meta: [{ title: "My Scan History · ILWIR" }] }),
  component: ScanAuditPage,
});

function outcomeBadge(o: string) {
  if (o === "scan_recorded") return { c: "text-emerald-glow border-emerald-core/40 bg-emerald-core/10", icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> };
  if (o === "already_scanned") return { c: "text-mist border-border bg-card/60", icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> };
  if (o === "rate_limited") return { c: "text-amber-300 border-amber-500/40 bg-amber-500/10", icon: <Clock className="h-3.5 w-3.5" aria-hidden="true" /> };
  return { c: "text-rose-300 border-rose-500/40 bg-rose-500/10", icon: <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> };
}

function ScanAuditPage() {
  const { matchId } = Route.useParams();
  const { user, isReady } = useAuthReady();
  const fn = useServerFn(listMyFlexMatchScanAudit);

  const { data, isLoading, error } = useQuery({
    queryKey: ["my-scan-audit", matchId],
    queryFn: () => fn({ data: { match_id: matchId } }),
    enabled: !!matchId && !!user,
  });

  if (!isReady) return <div className="grid min-h-screen place-items-center"><Loader2 className="h-6 w-6 animate-spin text-emerald-glow" /></div>;
  if (!user) return (
    <div className="grid min-h-screen place-items-center bg-background px-6 text-center">
      <div>
        <ShieldCheck className="mx-auto mb-4 h-12 w-12 text-emerald-glow" />
        <h1 className="font-display text-xl font-bold text-pearl">Sign in to view your scan history</h1>
        <Link to="/auth" className="mt-4 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-2.5 text-sm font-bold text-onyx">Sign in</Link>
      </div>
    </div>
  );

  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <Link to="/compete" className="mb-6 inline-flex items-center gap-1.5 text-[11px] text-mist hover:text-pearl">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Compete
      </Link>
      <h1 className="font-display text-2xl font-black text-pearl">My Scan History</h1>
      <p className="mt-1 text-sm text-mist/80">All recorded scan attempts for this match. Use this for dispute debugging.</p>

      <div className="mt-6 space-y-2">
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-emerald-glow" /></div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">{(error as any)?.message ?? "Failed to load history"}</div>
        ) : !data?.rows.length ? (
          <div className="rounded-2xl border border-border bg-card/60 p-6 text-center text-sm text-mist">No scan attempts yet for this match.</div>
        ) : data.rows.map((r: any) => {
          const b = outcomeBadge(r.outcome);
          return (
            <div key={r.id} className="flex items-center justify-between rounded-xl border border-border bg-card/60 px-4 py-3">
              <div className="flex items-center gap-3">
                <div className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${b.c}`}>
                  {b.icon}{r.outcome}
                </div>
                <span className="text-[11px] uppercase tracking-wider text-mist/60">side {r.side}</span>
              </div>
              <time className="text-[11px] text-mist/70" dateTime={r.created_at}>{new Date(r.created_at).toLocaleString()}</time>
            </div>
          );
        })}
      </div>
    </main>
  );
}
