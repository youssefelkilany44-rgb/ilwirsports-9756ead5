import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { getFlexMatchDisputeTimeline } from "@/lib/flex-leagues.functions";
import { voidFlexMatch, forceConfirmFlexMatch } from "@/lib/staff-surfaces.functions";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import {
  ArrowLeft,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Shield,
  Search,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Check,
} from "lucide-react";

export const Route = createFileRoute("/admin/flex-disputes/$matchId")({
  head: () => ({ meta: [{ title: "Flex Dispute Timeline · ILWIR Admin" }] }),
  component: DisputePage,
});

const PAGE_SIZE = 20;

function outcomeColor(o: string) {
  if (o === "scan_recorded") return "text-emerald-glow border-emerald-core/40 bg-emerald-core/10";
  if (o === "already_scanned") return "text-mist border-border bg-card/60";
  if (o === "rate_limited" || o === "qr_token_expired")
    return "text-amber-300 border-amber-500/40 bg-amber-500/10";
  return "text-rose-300 border-rose-500/40 bg-rose-500/10";
}

function DisputePage() {
  const { matchId } = Route.useParams();
  const qc = useQueryClient();
  const fn = useServerFn(getFlexMatchDisputeTimeline);
  const voidFn = useServerFn(voidFlexMatch);
  const forceConfirmFn = useServerFn(forceConfirmFlexMatch);
  const [recoveryReason, setRecoveryReason] = useState("");
  const [busyRecovery, setBusyRecovery] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-dispute-timeline", matchId],
    queryFn: () => fn({ data: { match_id: matchId } }),
    enabled: !!matchId,
    retry: false,
  });

  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <Link
        to="/admin"
        className="mb-6 inline-flex items-center gap-1.5 text-[11px] text-mist hover:text-pearl"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Admin
      </Link>
      <div className="flex items-center gap-3">
        <Shield className="h-6 w-6 text-emerald-glow" aria-hidden="true" />
        <h1 className="font-display text-2xl font-black text-pearl">Flex Match Dispute Timeline</h1>
      </div>
      <p className="mt-1 text-xs font-mono text-mist">match_id: {matchId}</p>

      <AdminSurfaceGuide entryId="flex-disputes" className="mt-4" />

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-glow" />
        </div>
      ) : error ? (
        <div className="mt-8 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-sm text-rose-200">
          <AlertTriangle className="mb-2 h-5 w-5" aria-hidden="true" />
          {(error as any)?.message ?? "Failed to load dispute timeline"}
        </div>
      ) : data ? (
        <>
          <section className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <p className="text-[10px] uppercase tracking-wider text-mist">Side A</p>
              <p className="mt-1 font-mono text-xs text-pearl break-all">
                {data.match.side_a_user_id ?? "—"}
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-[11px]">
                {data.match.side_a_scanned_at ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-glow" aria-hidden="true" />
                    <span className="text-emerald-glow">
                      Scanned {new Date(data.match.side_a_scanned_at).toLocaleString()}
                    </span>
                  </>
                ) : (
                  <span className="text-mist">Not yet scanned</span>
                )}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              <p className="text-[10px] uppercase tracking-wider text-mist">Side B</p>
              <p className="mt-1 font-mono text-xs text-pearl break-all">
                {data.match.side_b_user_id ?? "—"}
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-[11px]">
                {data.match.side_b_scanned_at ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-glow" aria-hidden="true" />
                    <span className="text-emerald-glow">
                      Scanned {new Date(data.match.side_b_scanned_at).toLocaleString()}
                    </span>
                  </>
                ) : (
                  <span className="text-mist">Not yet scanned</span>
                )}
              </p>
            </div>
          </section>

          <section className="mt-6 rounded-2xl border border-border bg-card/40 p-4 text-[11px] text-mist">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-pearl">Status:</span> {data.match.status}
            </div>
            {data.match.qr_token_expires_at && (
              <div className="mt-1 flex items-center gap-2">
                <Clock className="h-3 w-3" aria-hidden="true" />
                QR expires {new Date(data.match.qr_token_expires_at).toLocaleString()}
              </div>
            )}
          </section>

          <section className="mt-6 rounded-2xl border border-border bg-card/60 p-4">
            <h2 className="text-sm font-semibold text-pearl">Staff Dispute Recovery Actions</h2>
            <p className="mt-1 text-xs text-mist">
              Resolve or void this flex match with an auditable justification. Direct database writes are never required.
            </p>
            <div className="mt-3 space-y-2">
              <input
                type="text"
                value={recoveryReason}
                onChange={(e) => setRecoveryReason(e.target.value)}
                placeholder="Auditable reason for staff recovery action (min 3 characters)..."
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-pearl placeholder:text-mist"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyRecovery || recoveryReason.trim().length < 3 || data.match.status === "void"}
                  onClick={async () => {
                    setBusyRecovery(true);
                    try {
                      await voidFn({ data: { matchId, reason: recoveryReason.trim() } });
                      toast.success("Match marked as void with audit entry");
                      setRecoveryReason("");
                      qc.invalidateQueries({ queryKey: ["admin-dispute-timeline", matchId] });
                    } catch (e) {
                      toast.error((e as Error).message);
                    } finally {
                      setBusyRecovery(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Void Match
                </button>
                <button
                  type="button"
                  disabled={busyRecovery || recoveryReason.trim().length < 3 || data.match.status === "confirmed"}
                  onClick={async () => {
                    setBusyRecovery(true);
                    try {
                      await forceConfirmFn({ data: { matchId, reason: recoveryReason.trim() } });
                      toast.success("Match force-confirmed with audit entry");
                      setRecoveryReason("");
                      qc.invalidateQueries({ queryKey: ["admin-dispute-timeline", matchId] });
                    } catch (e) {
                      toast.error((e as Error).message);
                    } finally {
                      setBusyRecovery(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" /> Force Confirm Match
                </button>
              </div>
            </div>
          </section>

          <DisputeEventList events={data.events as any[]} />
        </>
      ) : null}
    </main>
  );
}

function DisputeEventList({ events }: { events: any[] }) {
  const [q, setQ] = useState("");
  const [side, setSide] = useState<"all" | "a" | "b">("all");
  const [outcome, setOutcome] = useState<string>("all");
  const [page, setPage] = useState(0);

  const outcomes = useMemo(
    () => Array.from(new Set(events.map((e) => e.outcome))).sort(),
    [events],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return events.filter((e) => {
      if (side !== "all" && e.side !== side) return false;
      if (outcome !== "all" && e.outcome !== outcome) return false;
      if (!needle) return true;
      const hay = [
        e.user_id,
        e.profile?.display_name,
        e.profile?.username,
        e.ip_address,
        e.user_agent,
        e.outcome,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [events, q, side, outcome]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const slice = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  return (
    <>
      <h2 className="mt-8 font-display text-lg font-bold text-pearl">
        Scan Audit Timeline ({filtered.length}/{events.length})
      </h2>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search
            className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist"
            aria-hidden="true"
          />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
            placeholder="Search user, IP, UA…"
            aria-label="Search dispute events"
            className="w-full rounded-full border border-border bg-card/60 py-1.5 pl-9 pr-3 text-[12px] text-pearl placeholder:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          />
        </div>
        <select
          value={side}
          onChange={(e) => {
            setSide(e.target.value as any);
            setPage(0);
          }}
          aria-label="Filter by side"
          className="rounded-full border border-border bg-card/60 px-3 py-1.5 text-[11px] font-semibold text-pearl"
        >
          <option value="all">All sides</option>
          <option value="a">Side A</option>
          <option value="b">Side B</option>
        </select>
        <select
          value={outcome}
          onChange={(e) => {
            setOutcome(e.target.value);
            setPage(0);
          }}
          aria-label="Filter by outcome"
          className="rounded-full border border-border bg-card/60 px-3 py-1.5 text-[11px] font-semibold text-pearl"
        >
          <option value="all">All outcomes</option>
          {outcomes.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3 space-y-2">
        {!slice.length ? (
          <div className="rounded-2xl border border-border bg-card/60 p-6 text-center text-sm text-mist">
            No scan attempts match these filters.
          </div>
        ) : (
          slice.map((e: any) => (
            <div key={e.id} className="rounded-xl border border-border bg-card/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${outcomeColor(e.outcome)}`}
                  >
                    {e.outcome}
                  </span>
                  <span className="text-[11px] uppercase tracking-wider text-mist">
                    side {e.side}
                  </span>
                </div>
                <time className="text-[11px] text-mist" dateTime={e.created_at}>
                  {new Date(e.created_at).toLocaleString()}
                </time>
              </div>
              <div className="mt-2 grid gap-1 text-[11px] text-mist/80 sm:grid-cols-2">
                <div>
                  <span className="text-mist">user:</span>{" "}
                  <span className="font-mono text-pearl">
                    {e.profile?.display_name ?? e.profile?.username ?? e.user_id}
                  </span>
                </div>
                <div className="font-mono break-all">
                  <span className="text-mist">ip:</span> {e.ip_address ?? "—"}
                </div>
                <div className="sm:col-span-2 break-all">
                  <span className="text-mist">ua:</span>{" "}
                  <span className="font-mono">{e.user_agent ?? "—"}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {pageCount > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={safePage === 0}
            aria-label="Previous page"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card/60 px-3 py-1.5 text-[11px] text-pearl disabled:opacity-40"
          >
            <ChevronLeft className="h-3 w-3" aria-hidden="true" /> Prev
          </button>
          <span className="text-[11px] text-mist">
            Page {safePage + 1} of {pageCount}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            disabled={safePage >= pageCount - 1}
            aria-label="Next page"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card/60 px-3 py-1.5 text-[11px] text-pearl disabled:opacity-40"
          >
            Next <ChevronRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
