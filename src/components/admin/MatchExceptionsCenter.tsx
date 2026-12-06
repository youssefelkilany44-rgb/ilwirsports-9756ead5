/**
 * MatchExceptionsCenter — the competitions operations hub.
 *
 * Five priority strips, each a LIVE count over a real table: approvals
 * (review queues), pending payments (league_teams), open disputes
 * (flex_matches), missing scores (kick-off passed, no result), and the
 * client-error feed (client_errors, 24h) — which stands in for "failed
 * notifications" because no such table exists and a hub that invents a zero
 * is worse than one that shows the errors operators actually get.
 *
 * Below the strips: the one-click publish toggle for draft leagues and the
 * dispute resolution modal (evidence note + manual override with set scores).
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Gavel,
  Loader2,
  Plus,
  Scale,
  Send,
  TimerReset,
  Trash2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import {
  getMatchExceptionsHub,
  adminResolveFlexDispute,
} from "@/lib/admin-competitions-hub.functions";
import { publishLeague } from "@/lib/leagues.functions";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { DisputeNote } from "@/components/admin/DisputeNote";
import { StaffFlexRescheduleAction } from "@/components/staff/StaffFlexRescheduleAction";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";

type SetRow = { a: string; b: string };

const TONES = {
  gold: {
    chip: "border-gold/30",
    row: "border-gold/30 bg-gold/8",
    value: "text-gold",
  },
  emerald: {
    chip: "border-emerald-core/30",
    row: "border-emerald-core/30 bg-emerald-core/8",
    value: "text-emerald-glow",
  },
  red: {
    chip: "border-destructive/35",
    row: "border-destructive/35 bg-destructive/8",
    value: "text-destructive",
  },
} as const;

function Strip({
  to,
  tone,
  icon,
  label,
  value,
  hint,
}: {
  to?: string;
  tone: keyof typeof TONES;
  icon: React.ReactNode;
  label: string;
  value: number;
  hint: string;
}) {
  const t = TONES[tone];
  const inner = (
    <>
      <span className={`grid size-9 shrink-0 place-items-center rounded-xl bg-obsidian ring-1 ${t.chip}`}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
          {label}
        </span>
        <span className="block truncate text-[11px] text-mist">{hint}</span>
      </span>
      <span className={`shrink-0 font-mono text-2xl font-black tabular-nums ${t.value}`}>
        {value}
      </span>
      {to ? <ChevronRight className="size-4 shrink-0 text-mist" /> : null}
    </>
  );
  const cls = `flex items-center gap-3 rounded-2xl border p-3 ${t.row}`;
  return (
    <motion.div whileTap={{ scale: 0.98 }} transition={{ type: "spring", duration: 0.3, bounce: 0 }}>
      {to ? (
        <Link to={to as any} className={cls}>
          {inner}
        </Link>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </motion.div>
  );
}

export function MatchExceptionsCenter() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const hubFn = useServerFn(getMatchExceptionsHub);
  const publishFn = useServerFn(publishLeague);
  const resolveFn = useServerFn(adminResolveFlexDispute);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["admin-competitions-hub"],
    queryFn: () => hubFn(),
  });

  const publish = useMutation({
    mutationFn: (leagueId: string) => publishFn({ data: { league_id: leagueId, publish: true } }),
    onSuccess: () => {
      toast.success("League published — it's live in Compete now");
      qc.invalidateQueries({ queryKey: ["admin-competitions-hub"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not publish"),
  });

  const confirmPublish = (leagueId: string, name: string) => {
    // Reversible (the league can go back to draft) but public the moment it
    // lands — so it asks the same way unpublishing does.
    if (window.confirm(`Publish "${name}"? It goes live in Compete immediately.`))
      publish.mutate(leagueId);
  };

  // Dispute modal state: one match at a time, sets edited as text rows.
  const [disputeId, setDisputeId] = useState<string | null>(null);
  const [winner, setWinner] = useState<"a" | "b">("a");
  const [sets, setSets] = useState<SetRow[]>([{ a: "", b: "" }]);

  const openDispute = (id: string) => {
    setDisputeId(id);
    setWinner("a");
    setSets([{ a: "", b: "" }]);
  };

  const resolve = useMutation({
    mutationFn: (matchId: string) =>
      resolveFn({
        data: {
          match_id: matchId,
          winner_side: winner,
          sets: sets
            .filter((s) => s.a !== "" && s.b !== "")
            .map((s) => ({ a: Number(s.a), b: Number(s.b) })),
        },
      }),
    onSuccess: () => {
      toast.success("Dispute resolved — result confirmed");
      setDisputeId(null);
      qc.invalidateQueries({ queryKey: ["admin-competitions-hub"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not resolve the dispute"),
  });

  const validResolve = sets.some((s) => s.a !== "" && s.b !== "");

  if (isLoading) {
    return (
      <div className="grid gap-2.5" aria-busy="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-2xl border border-border bg-card/50" />
        ))}
      </div>
    );
  }
  if (isError) {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-center">
        <p className="text-sm text-destructive">{(error as Error).message}</p>
        <button
          onClick={() => refetch()}
          className="mt-3 rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
        >
          Try again
        </button>
      </div>
    );
  }

  const c = data!.counts;
  const dispute = (data!.disputes as any[]).find((d) => d.id === disputeId);

  return (
    <div className="space-y-6">
      <AdminSurfaceGuide entryId="competitions-queue" />

      {/* ── PRIORITY STRIPS ── */}
      <div className="grid gap-2.5">
        <Strip
          to="/admin/competitions-queue"
          tone="gold"
          icon={<CheckCircle2 className="size-4 text-gold" />}
          label="Awaiting approvals"
          value={c.approvals}
          hint="Community leagues + tournaments under review"
        />
        <Strip
          tone="emerald"
          icon={<CreditCard className="size-4 text-emerald-glow" />}
          label="Pending payments"
          value={c.pendingPayments}
          hint="Team registrations holding at pending_payment"
        />
        <Strip
          tone="red"
          icon={<Scale className="size-4 text-destructive" />}
          label="Open disputes"
          value={c.openDisputes}
          hint="Flex results a player has contested"
        />
        <Strip
          tone="gold"
          icon={<TimerReset className="size-4 text-gold" />}
          label="Missing scores"
          value={c.missingScores}
          hint="Kick-off passed, no result entered"
        />
        <Strip
          tone="red"
          icon={<Zap className="size-4 text-destructive" />}
          label="Client errors · 24h"
          value={c.clientErrors24h}
          hint="No failed-notifications table exists — this is the live error feed"
        />
      </div>

      {/* ── ONE-CLICK PUBLISH ── */}
      <section>
        <h2 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
          Draft leagues · publish
        </h2>
        {(data!.draftLeagues as any[]).length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-5 text-center text-[12px] text-mist">
            No draft leagues waiting.
          </p>
        ) : (
          <ul className="grid gap-2">
            {(data!.draftLeagues as any[]).map((l) => (
              <li
                key={l.id}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card/70 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-bold text-pearl">{l.name}</p>
                  <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-mist">
                    review: {l.review_status ?? "none"}
                  </p>
                </div>
                <motion.button
                  type="button"
                  onClick={() => confirmPublish(l.id, l.name)}
                  disabled={publish.isPending}
                  whileTap={{ scale: 0.96 }}
                  transition={{ type: "spring", duration: 0.3, bounce: 0 }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-emerald px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft disabled:opacity-50"
                >
                  {publish.isPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Zap className="size-3.5" />
                  )}
                  Publish
                </motion.button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── OPEN DISPUTES ── */}
      <section>
        <h2 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
          Dispute queue
        </h2>
        {(data!.disputes as any[]).length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-5 text-center text-[12px] text-mist">
            No contested results. The ladder is quiet.
          </p>
        ) : (
          <ul className="grid gap-2">
            {(data!.disputes as any[]).map((d) => (
              <li key={d.id}>
                <motion.button
                  type="button"
                  onClick={() => openDispute(d.id)}
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: "spring", duration: 0.3, bounce: 0 }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-destructive/25 bg-card/70 p-3 text-left"
                >
                  <Gavel className="size-4 shrink-0 text-destructive" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-sm font-bold text-pearl">
                      {(d.season as any)?.league?.name ?? "Flex ladder"} ·{" "}
                      {(d.season as any)?.name ?? "Season"}
                    </span>
                    <DisputeNote note={(d.result as any)?.dispute_note} variant="list" />
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-mist" />
                </motion.button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── ACTIVE FLEX MATCHES ── */}
      <section>
        <h2 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
          {t("league.admin.competitions.flexRescheduling")}
        </h2>
        {(data!.activeFlexMatches as any[]).length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-5 text-center text-[12px] text-mist">
            {t("league.admin.competitions.noActiveFlexMatches")}
          </p>
        ) : (
          <ul className="grid gap-2">
            {(data!.activeFlexMatches as any[]).map((match) => {
              const league = match.season?.league;
              const sideA = match.side_a?.profiles?.display_name ?? t("league.console.disputes.sideA");
              const sideB = match.side_b?.profiles?.display_name ?? t("league.console.disputes.sideB");
              return (
                <li
                  key={match.id}
                  className="grid gap-3 rounded-2xl border border-gold/20 bg-card/70 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold text-pearl">
                      {league?.name ?? t("league.admin.competitions.defaultFlexLeague")} ·{" "}
                      {match.season?.name ?? t("league.admin.competitions.defaultSeason")}
                    </p>
                    <p className="truncate text-xs text-mist">
                      {sideA} · {sideB}
                    </p>
                    <p className="mt-1 text-[11px] text-mist">
                      {match.scheduled_at
                        ? new Date(match.scheduled_at).toLocaleString()
                        : t("league.admin.competitions.noTimeSet")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {league?.id ? (
                      <Link
                        to="/flexmatch/$leagueId/$matchId"
                        params={{ leagueId: league.id, matchId: match.id }}
                        className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-xs font-semibold text-pearl"
                      >
                        {t("league.admin.competitions.openMatch")}
                      </Link>
                    ) : null}
                    <StaffFlexRescheduleAction
                      matchId={match.id}
                      status={match.status}
                      currentScheduledAt={match.scheduled_at}
                      onDone={() => qc.invalidateQueries({ queryKey: ["admin-competitions-hub"] })}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {data!.counts.activeFlexMatches > data!.activeFlexMatches.length && (
          <p className="mt-2 text-[10px] text-mist">
            {t("league.admin.competitions.showing")} {data!.activeFlexMatches.length}{" "}
            {t("league.admin.competitions.of")} {data!.counts.activeFlexMatches}{" "}
            {t("league.admin.competitions.activeMatches")}
          </p>
        )}
      </section>

      {/* ── TEAM LEAGUE SHEET DISPUTES ── */}
      {(data!.sheetDisputes as any[]).length > 0 && (
        <section>
          <h2 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
            Score-sheet objections
          </h2>
          <ul className="grid gap-2">
            {(data!.sheetDisputes as any[]).map((f) => (
              <li
                key={f.id}
                className="flex items-center gap-3 rounded-2xl border border-gold/25 bg-card/70 p-3"
              >
                <Scale className="size-4 shrink-0 text-gold" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-pearl">
                    {(f.season as any)?.league?.name ?? "League"} ·{" "}
                    {(f.season as any)?.name ?? "Season"}
                  </p>
                  <p className="truncate text-[11px] text-mist">
                    {f.sheet_dispute_note ?? "Captain objected — no note."}
                  </p>
                </div>
                <Link
                  to="/leagues/$leagueId/console"
                  search={{ tab: "disputes" }}
                  params={{ leagueId: (f.season as any)?.league?.id ?? "" }}
                  className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
                >
                  Console →
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[10px] text-mist">
            Score-sheet objections are settled between the captains and the organizer — the
            console shows the sign-off state.
          </p>
        </section>
      )}

      {/* ── MISSING SCORES ── */}
      <section>
        <h2 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
          Missing scores · league fixtures
        </h2>
        {(data!.missing as any[]).length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-5 text-center text-[12px] text-mist">
            Every kicked-off fixture has a result.
          </p>
        ) : (
          <ul className="grid gap-2">
            {(data!.missing as any[]).map((f) => (
              <li
                key={f.id}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card/70 p-3"
              >
                <AlertTriangle className="size-4 shrink-0 text-gold" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-pearl">
                    {(f.season as any)?.league?.name ?? "League"} ·{" "}
                    {(f.season as any)?.name ?? "Season"}
                  </p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-mist">
                    Round {f.round} ·{" "}
                    {f.scheduled_at
                      ? new Date(f.scheduled_at).toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "past kick-off"}
                  </p>
                </div>
                <Link
                  to="/leagues/$leagueId/console"
                  search={{ tab: "fixtures" }}
                  params={{ leagueId: (f.season as any)?.league?.id ?? "" }}
                  className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
                >
                  Console →
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── DISPUTE RESOLUTION MODAL ── */}
      <Dialog
        open={!!disputeId}
        onOpenChange={(v) => {
          if (!v) setDisputeId(null);
        }}
      >
        <DialogContent className="max-w-md bg-onyx">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-pearl">
              Resolve dispute
            </DialogTitle>
            <DialogDescription className="font-mono text-[10px] uppercase tracking-[0.2em] text-mist">
              {(dispute?.season as any)?.league?.name ?? "Flex ladder"} · manual override
            </DialogDescription>
          </DialogHeader>

            {dispute && (
              <div className="rounded-xl border border-border bg-card/50 p-3">
                <p className="font-mono text-[9px] font-bold uppercase tracking-[0.24em] text-mist">
                  Reported result
                </p>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px]">
                  <span className="min-w-0 flex-1 truncate text-pearl">
                    {dispute.side_a?.profiles?.display_name ?? "Side A"}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-mist">
                    {winner === "a" ? "◀ winner" : "vs"}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-right text-pearl">
                    {dispute.side_b?.profiles?.display_name ?? "Side B"}
                  </span>
                </div>
                {dispute.result?.sets && (
                  <p className="mt-1.5 text-center font-mono text-sm font-bold tabular-nums text-pearl">
                    {(dispute.result.sets as Array<{ a: number; b: number }>)
                      .map((s) => `${s.a}–${s.b}`)
                      .join("  ·  ")}
                  </p>
                )}
                {dispute.result?.reported_at && (
                  <p className="mt-1 text-center font-mono text-[9px] uppercase tracking-[0.18em] text-mist">
                    Reported {new Date(dispute.result.reported_at).toLocaleDateString()}
                  </p>
                )}
              </div>
            )}

            <DisputeNote note={dispute?.result?.dispute_note} variant="detail" />

            <div className="flex overflow-hidden rounded-full border border-border">
              {(
                [
                  ["a", "Side A won"],
                  ["b", "Side B won"],
                ] as const
              ).map(([side, label]) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setWinner(side)}
                  aria-pressed={winner === side}
                  className={`flex-1 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.16em] ${
                    winner === side ? "bg-emerald-glow/15 text-emerald-glow" : "text-mist"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <p className="font-mono text-[9px] font-bold uppercase tracking-[0.24em] text-mist">
                Set scores
              </p>
              {sets.map((s, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={s.a}
                    onChange={(e) =>
                      setSets((prev) =>
                        prev.map((r, j) =>
                          j === i ? { ...r, a: e.target.value.replace(/\D/g, "").slice(0, 2) } : r,
                        ),
                      )
                    }
                    inputMode="numeric"
                    aria-label={`Set ${i + 1} side A games`}
                    placeholder="A"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-center font-mono text-sm tabular-nums text-pearl outline-none focus:border-emerald-core/50"
                  />
                  <span className="shrink-0 font-mono text-xs text-mist">–</span>
                  <input
                    value={s.b}
                    onChange={(e) =>
                      setSets((prev) =>
                        prev.map((r, j) =>
                          j === i ? { ...r, b: e.target.value.replace(/\D/g, "").slice(0, 2) } : r,
                        ),
                      )
                    }
                    inputMode="numeric"
                    aria-label={`Set ${i + 1} side B games`}
                    placeholder="B"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-center font-mono text-sm tabular-nums text-pearl outline-none focus:border-emerald-core/50"
                  />
                  <button
                    type="button"
                    aria-label="Remove set"
                    disabled={sets.length === 1}
                    onClick={() => setSets((prev) => prev.filter((_, j) => j !== i))}
                    className="grid size-9 shrink-0 place-items-center rounded-xl border border-border text-destructive disabled:opacity-40"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setSets((prev) => [...prev, { a: "", b: "" }])}
                disabled={sets.length >= 7}
                className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow disabled:opacity-40"
              >
                <Plus className="size-3" /> Add set
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <Link
                to="/admin/flex-disputes/$matchId"
                params={{ matchId: disputeId ?? "" }}
                className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-mist underline-offset-4 hover:underline"
              >
                Full timeline
              </Link>
              <motion.button
                type="button"
                disabled={!validResolve || resolve.isPending}
                onClick={() => resolve.mutate(disputeId!)}
                whileTap={{ scale: 0.96 }}
                transition={{ type: "spring", duration: 0.3, bounce: 0 }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-emerald px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft disabled:opacity-50"
              >
                {resolve.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                Confirm result
              </motion.button>
            </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
