import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getFlexMatchDisputeTimeline } from "@/lib/flex-leagues.functions";
import { ArrowLeft, Loader2, CheckCircle2, AlertTriangle, Clock, Shield } from "lucide-react";

export const Route = createFileRoute("/admin/flex-disputes/$matchId")({
  head: () => ({ meta: [{ title: "Flex Dispute Timeline · ILWIR Admin" }] }),
  component: DisputePage,
});

function outcomeColor(o: string) {
  if (o === "scan_recorded") return "text-emerald-glow border-emerald-core/40 bg-emerald-core/10";
  if (o === "already_scanned") return "text-mist border-border bg-card/60";
  if (o === "rate_limited" || o === "qr_token_expired") return "text-amber-300 border-amber-500/40 bg-amber-500/10";
  return "text-rose-300 border-rose-500/40 bg-rose-500/10";
}

function DisputePage() {
  const { matchId } = Route.useParams();
  const fn = useServerFn(getFlexMatchDisputeTimeline);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-dispute-timeline", matchId],
    queryFn: () => fn({ data: { match_id: matchId } }),
    enabled: !!matchId,
    retry: false,
  });

  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <Link to="/admin" className="mb-6 inline-flex items-center gap-1.5 text-[11px] text-mist hover:text-pearl">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Admin
      </Link>
      <div className="flex items-center gap-3">
        <Shield className="h-6 w-6 text-emerald-glow" aria-hidden="true" />
        <h1 className="font-display text-2xl font-black text-pearl">Flex Match Dispute Timeline</h1>
      </div>
      <p className="mt-1 text-xs font-mono text-mist/60">match_id: {matchId}</p>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-emerald-glow" /></div>
      ) : error ? (
        <div className="mt-8 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-sm text-rose-200">
          <AlertTriangle className="mb-2 h-5 w-5" aria-hidden="true" />
          {(error as any)?.message ?? "Failed to load dispute timeline"}
        </div>
      ) : data ? (
        <>
          <section className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <p className="text-[10px] uppercase tracking-wider text-mist/60">Side A</p>
              <p className="mt-1 font-mono text-xs text-pearl break-all">{data.match.side_a_user_id ?? "—"}</p>
              <p className="mt-2 flex items-center gap-1.5 text-[11px]">
                {data.match.side_a_scanned_at ? <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-glow" aria-hidden="true" /><span className="text-emerald-glow">Scanned {new Date(data.match.side_a_scanned_at).toLocaleString()}</span></> : <span className="text-mist/60">Not yet scanned</span>}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <p className="text-[10px] uppercase tracking-wider text-mist/60">Side B</p>
              <p className="mt-1 font-mono text-xs text-pearl break-all">{data.match.side_b_user_id ?? "—"}</p>
              <p className="mt-2 flex items-center gap-1.5 text-[11px]">
                {data.match.side_b_scanned_at ? <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-glow" aria-hidden="true" /><span className="text-emerald-glow">Scanned {new Date(data.match.side_b_scanned_at).toLocaleString()}</span></> : <span className="text-mist/60">Not yet scanned</span>}
              </p>
            </div>
          </section>

          <section className="mt-6 rounded-2xl border border-border bg-card/40 p-4 text-[11px] text-mist">
            <div className="flex items-center gap-2"><span className="font-semibold text-pearl">Status:</span> {data.match.status}</div>
            {data.match.qr_token_expires_at && (
              <div className="mt-1 flex items-center gap-2"><Clock className="h-3 w-3" aria-hidden="true" />QR expires {new Date(data.match.qr_token_expires_at).toLocaleString()}</div>
            )}
          </section>

          <h2 className="mt-8 font-display text-lg font-bold text-pearl">Scan Audit Timeline ({data.events.length})</h2>
          <div className="mt-3 space-y-2">
            {!data.events.length ? (
              <div className="rounded-2xl border border-border bg-card/60 p-6 text-center text-sm text-mist">No scan attempts recorded.</div>
            ) : data.events.map((e: any) => (
              <div key={e.id} className="rounded-xl border border-border bg-card/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${outcomeColor(e.outcome)}`}>{e.outcome}</span>
                    <span className="text-[11px] uppercase tracking-wider text-mist/60">side {e.side}</span>
                  </div>
                  <time className="text-[11px] text-mist/70" dateTime={e.created_at}>{new Date(e.created_at).toLocaleString()}</time>
                </div>
                <div className="mt-2 grid gap-1 text-[11px] text-mist/80 sm:grid-cols-2">
                  <div><span className="text-mist/50">user:</span> <span className="font-mono text-pearl">{e.profile?.display_name ?? e.profile?.username ?? e.user_id}</span></div>
                  <div className="font-mono break-all"><span className="text-mist/50">ip:</span> {e.ip_address ?? "—"}</div>
                  <div className="sm:col-span-2 break-all"><span className="text-mist/50">ua:</span> <span className="font-mono">{e.user_agent ?? "—"}</span></div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </main>
  );
}
