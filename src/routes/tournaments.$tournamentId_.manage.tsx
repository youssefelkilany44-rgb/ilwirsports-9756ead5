/**
 * Step 18 (TRN-2) — Organizer console.
 * Fee tracking + approve pending registrations + score entry on matches +
 * "Schedule as session" so QR check-in / host tools reuse the sessions stack.
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, CheckCircle2, Loader2, CalendarPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  listRegistrations,
  approveRegistration,
  scheduleMatchAsSession,
} from "@/lib/tournament-registrations.functions";
import { useUserId } from "@/hooks/use-user-id";
import { ReviewStatusBanner } from "@/components/organizer/ReviewStatusBanner";
import { EarningsTab } from "@/components/organizer/EarningsTab";
import type { MatchRow } from "@/components/tournaments/MatchCard";

export const Route = createFileRoute("/tournaments/$tournamentId_/manage")({
  head: () => ({ meta: [{ title: "Manage Tournament — ILWIR" }] }),
  component: () => (
    <FeatureGate feature="tournaments">
      <ManagePage />
    </FeatureGate>
  ),
});

function ManagePage() {
  const { tournamentId } = Route.useParams();
  const navigate = useNavigate();
  const uid = useUserId();
  const qc = useQueryClient();
  const listFn = useServerFn(listRegistrations);
  const approveFn = useServerFn(approveRegistration);
  const scheduleFn = useServerFn(scheduleMatchAsSession);

  const { data: t } = useQuery({
    queryKey: ["t-manage", tournamentId],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournaments")
        .select("id, name, created_by, status, fee_cents, max_teams, teams_joined, review_status, review_note")
        .eq("id", tournamentId)
        .single();
      return data;
    },
  });

  const isOrganizer = !!uid && !!t && t.created_by === uid;

  const { data: regs, isLoading: regsLoading } = useQuery({
    queryKey: ["t-regs", tournamentId],
    queryFn: () => listFn({ data: { tournament_id: tournamentId } }),
    enabled: isOrganizer,
  });

  const { data: matches } = useQuery({
    queryKey: ["t-matches-manage", tournamentId],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournament_matches")
        .select(
          "id, tournament_id, round, bracket_slot, home_team_id, away_team_id, home_score, away_score, completed_at, session_id",
        )
        .eq("tournament_id", tournamentId)
        .order("round");
      return (data ?? []) as (MatchRow & { session_id: string | null })[];
    },
    enabled: isOrganizer,
  });

  const { data: teams } = useQuery({
    queryKey: ["t-teams-manage", tournamentId],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournament_teams")
        .select("id, name")
        .eq("tournament_id", tournamentId);
      return data ?? [];
    },
    enabled: isOrganizer,
  });

  if (!uid || (t && !isOrganizer)) {
    return (
      <div className="min-h-screen grid place-items-center p-6 text-center">
        <div>
          <p className="text-sm text-muted-foreground mb-3">
            Only the tournament organizer can manage this tournament.
          </p>
          <Link
            to="/tournaments/$tournamentId"
            params={{ tournamentId }}
            className="text-primary text-sm font-medium"
          >
            Back to tournament
          </Link>
        </div>
      </div>
    );
  }

  if (!t) {
    return (
      <div className="min-h-screen grid place-items-center">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  const teamNames = Object.fromEntries((teams ?? []).map((x) => [x.id, x.name]));
  const pending = (regs ?? []).filter((r) => r.status === "pending_payment");
  const confirmed = (regs ?? []).filter((r) => r.status === "confirmed");
  const revenueCents = confirmed.reduce((s, r) => s + (r.amount_cents ?? 0), 0);

  async function handleApprove(id: string) {
    try {
      await approveFn({ data: { registration_id: id } });
      toast.success("Approved");
      qc.invalidateQueries({ queryKey: ["t-regs", tournamentId] });
      qc.invalidateQueries({ queryKey: ["t-manage", tournamentId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handleSchedule(matchId: string) {
    const when = prompt("Match start (YYYY-MM-DD HH:mm)");
    if (!when) return;
    const iso = new Date(when.replace(" ", "T")).toISOString();
    try {
      const { session_id } = await scheduleFn({
        data: { match_id: matchId, starts_at: iso },
      });
      toast.success("Scheduled as session");
      qc.invalidateQueries({ queryKey: ["t-matches-manage", tournamentId] });
      navigate({ to: "/sessions/$sessionId" as any, params: { sessionId: session_id } as any });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="min-h-screen pb-24">
      <div className="px-4 pt-6 flex items-center gap-3">
        <button onClick={() => history.back()} className="p-2 -ml-2">
          <ArrowLeft className="size-5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">
            Organizer console
          </p>
          <h1 className="text-xl font-semibold truncate">{t.name}</h1>
        </div>
      </div>

      <div className="px-4 mt-4">
        <ReviewStatusBanner
          competitionType="tournament"
          competitionId={tournamentId}
          reviewStatus={(t as any).review_status}
          reviewNote={(t as any).review_note}
          invalidateKey={["t-manage", tournamentId]}
        />
      </div>

      <div className="px-4 mt-6 grid grid-cols-3 gap-3">

        <Stat label="Teams" value={`${t.teams_joined ?? 0}/${t.max_teams}`} />
        <Stat label="Pending" value={String(pending.length)} />
        <Stat
          label="Revenue"
          value={t.fee_cents ? `RM ${(revenueCents / 100).toFixed(0)}` : "Free"}
        />
      </div>

      <section className="px-4 mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">
          Registrations
        </h2>
        {regsLoading && <Loader2 className="size-4 animate-spin" />}
        <div className="space-y-2">
          {(regs ?? []).map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-border bg-card/60 p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{r.team_name}</div>
                <div className="text-[11px] text-muted-foreground truncate">
                  {r.captain?.display_name ?? "—"} · {r.payment_method}
                  {r.payment_ref ? ` · ${r.payment_ref}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`text-[10px] uppercase tracking-wider px-2 py-1 rounded-full border ${
                    r.status === "confirmed"
                      ? "border-emerald-500/40 text-emerald-400"
                      : r.status === "pending_payment"
                        ? "border-amber-500/40 text-amber-400"
                        : "border-border text-muted-foreground"
                  }`}
                >
                  {r.status}
                </span>
                {r.status === "pending_payment" && (
                  <button
                    onClick={() => handleApprove(r.id)}
                    className="inline-flex items-center gap-1 text-xs rounded-full bg-primary text-primary-foreground px-3 py-1.5"
                  >
                    <CheckCircle2 className="size-3.5" /> Approve
                  </button>
                )}
              </div>
            </div>
          ))}
          {!regsLoading && (regs?.length ?? 0) === 0 && (
            <p className="text-sm text-muted-foreground">No registrations yet.</p>
          )}
        </div>
      </section>

      {(matches?.length ?? 0) > 0 && (
        <section className="px-4 mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">
            Matches
          </h2>
          <div className="space-y-2">
            {(matches ?? []).map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-border bg-card/60 p-3"
              >
                <div className="flex items-center justify-between text-sm">
                  <span>
                    R{m.round} ·{" "}
                    {teamNames[m.home_team_id ?? ""] ?? "TBD"} vs{" "}
                    {teamNames[m.away_team_id ?? ""] ?? "TBD"}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {m.completed_at ? `${m.home_score}–${m.away_score}` : "—"}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-end gap-2">
                  {m.session_id ? (
                    <Link
                      to={"/sessions/$sessionId" as any}
                      params={{ sessionId: m.session_id } as any}
                      className="text-xs text-primary"
                    >
                      Open session →
                    </Link>
                  ) : (
                    <button
                      onClick={() => handleSchedule(m.id)}
                      className="inline-flex items-center gap-1 text-xs rounded-full bg-card border border-border px-3 py-1.5"
                    >
                      <CalendarPlus className="size-3.5" /> Schedule as session
                    </button>
                  )}
                  <Link
                    to="/tournaments/$tournamentId/matches/$matchId"
                    params={{ tournamentId, matchId: m.id }}
                    className="text-xs rounded-full bg-primary text-primary-foreground px-3 py-1.5"
                  >
                    Enter score
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-6 rounded-2xl border border-border bg-card/40">
        <div className="border-b border-border px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Earnings
        </div>
        <EarningsTab />
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card/60 p-3">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 font-semibold tabular-nums">{value}</div>
    </div>
  );
}
