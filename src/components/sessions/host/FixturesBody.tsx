/**
 * FixturesBody — host console "Fixtures" tab.
 *
 * Empty-state offers 3 generation methods (manual / balanced shuffle / AI
 * smart balance) gated by membership tier. Once published, renders one card
 * per team with member rosters, captain controls, reassignment dropdowns,
 * bench section, and a pending switch-request panel.
 *
 * Solo-sport defense-in-depth: renders a teaching card if sport is solo.
 */
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Crown, History, Loader2, Lock, Pencil, Shuffle, Users, Zap } from "lucide-react";
import { AvatarTier } from "@/components/identity/AvatarTier";
import { PremiumCard } from "@/components/ui/ilwir/PremiumCard";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMembership } from "@/hooks/use-membership";
import { useI18n } from "@/lib/i18n";
import { hasPerk } from "@/lib/membership-perks";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import {
  generateSessionFixtures,
  reassignPlayerToTeam,
  appointTeamCaptain,
  decideTeamSwitch,
  getSessionFixturesSnapshot,
  listFixturesAudit,
} from "@/lib/session-fixtures.functions";

const SOLO_SLUGS = new Set(["running", "cycling", "hiking", "gym", "fitness"]);

type Props = {
  sessionId: string;
  sportSlug?: string | null;
};

export default function FixturesBody({ sessionId, sportSlug }: Props) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const membership = useMembership();
  const tier = membership.tier ?? "free";
  const membershipResolved = membership.isResolved && membership.tier !== null;
  const canShuffle = membershipResolved && hasPerk(tier, "fixtures.balanced");
  const canAI = membershipResolved && hasPerk(tier, "fixtures.ai_balance");

  const snapshotFn = useServerFn(getSessionFixturesSnapshot);
  const generateFn = useServerFn(generateSessionFixtures);
  const reassignFn = useServerFn(reassignPlayerToTeam);
  const captainFn = useServerFn(appointTeamCaptain);
  const decideFn = useServerFn(decideTeamSwitch);
  const auditFn = useServerFn(listFixturesAudit);

  const { data, isLoading } = useQuery({
    queryKey: ["session-fixtures", sessionId],
    queryFn: () => snapshotFn({ data: { session_id: sessionId } }) as any,
  });

  const { data: auditData } = useQuery({
    queryKey: ["session-fixtures-audit", sessionId],
    queryFn: () => auditFn({ data: { session_id: sessionId } }) as any,
    staleTime: 30_000,
  });

  const [resolvedSportSlug, setResolvedSportSlug] = useState<string | null>(sportSlug ?? null);
  useEffect(() => {
    if (sportSlug || resolvedSportSlug) return;
    let cancelled = false;
    (async () => {
      try {
        const { data: row } = await supabase
          .from("sessions")
          .select("sports(slug)")
          .eq("id", sessionId)
          .maybeSingle();
        const slug = ((row as any)?.sports?.slug ?? null) as string | null;
        if (!cancelled && slug) setResolvedSportSlug(slug);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, sportSlug, resolvedSportSlug]);

  useEffect(() => {
    const invalidate = () => qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
    const tables = [
      "session_fixtures",
      "session_teams",
      "session_team_members",
      "session_team_switch_requests",
    ];
    const cleanup = createSafeChannel(`session-fixtures:${sessionId}`, (ch) => {
      for (const table of tables) {
        ch.on(
          "postgres_changes" as any,
          { event: "*", schema: "public", table, filter: `session_id=eq.${sessionId}` },
          invalidate,
        );
      }
    });
    return cleanup;
  }, [sessionId, qc]);

  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{
    method: "manual" | "balanced_shuffle" | "ai_smart_balance";
    regenerate: boolean;
  } | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [optimisticPublishing, setOptimisticPublishing] = useState(false);

  function requestGenerate(
    method: "manual" | "balanced_shuffle" | "ai_smart_balance",
    regenerate = false,
  ) {
    if (method === "balanced_shuffle" && !canShuffle) {
      toast.error("Balanced shuffle is an ILWIR+ perk.");
      return;
    }
    if (method === "ai_smart_balance" && !canAI) {
      toast.error("AI smart balance is a Pro+ perk.");
      return;
    }
    setPublishError(null);
    setConfirm({ method, regenerate });
  }

  async function runGenerate() {
    if (!confirm) return;
    const { method } = confirm;
    setBusy("generate");
    setPublishError(null);
    setOptimisticPublishing(true);
    try {
      await generateFn({ data: { session_id: sessionId, method } });
      toast.success("Fixtures published — squad notified.");
      qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-fixtures-audit", sessionId] });
      setConfirm(null);
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      let friendly = "Couldn't generate fixtures. Try again.";
      if (msg.includes("FIXTURES_NOT_APPLICABLE")) friendly = "Fixtures don't apply to this sport.";
      else if (msg.includes("NO_PLAYERS")) friendly = "No joined players yet — can't pick teams.";
      else if (msg.includes("MEMBERSHIP_REQUIRED")) friendly = "Upgrade required for this method.";
      else if (msg.includes("HOST_ONLY")) friendly = "Only the host can publish.";
      setPublishError(friendly);
      toast.error(friendly);
    } finally {
      setBusy(null);
      setOptimisticPublishing(false);
    }
  }

  const effectiveSportSlug = sportSlug ?? resolvedSportSlug;
  if (effectiveSportSlug && SOLO_SLUGS.has(effectiveSportSlug.toLowerCase())) {
    return (
      <PremiumCard className="p-5 text-center">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
          <Zap aria-hidden className="h-3 w-3" strokeWidth={2.6} /> Fixtures
        </p>
        <h2 className="mt-1 font-display text-lg text-pearl">Not for solo sports</h2>
        <p className="mt-2 text-sm text-mist">
          Fixtures don't apply to {effectiveSportSlug}. Track personal times instead.
        </p>
      </PremiumCard>
    );
  }

  if (isLoading) {
    return (
      <div className="grid place-items-center py-16 text-mist">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  const fixture = (data as any)?.fixture ?? null;

  // For the empty state, show host who has joined so they know exactly who
  // will be split. We keep this query out of the main snapshot to avoid
  // touching server contract.
  const { data: joined } = useQuery({
    queryKey: ["session-joined-roster", sessionId],
    enabled: !fixture,
    queryFn: async () => {
      const { data: rows } = await supabase
        .from("session_participants")
        .select("user_id,status")
        .eq("session_id", sessionId)
        .in("status", ["joined", "attended"]);
      const ids = ((rows as any[]) ?? []).map((r) => r.user_id);
      if (ids.length === 0) return [] as { id: string; first: string }[];
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name")
        .in("id", ids);
      return ((profs as any[]) ?? []).map((p) => ({
        id: p.id,
        first: String(p.display_name ?? "Player").split(" ")[0],
      }));
    },
  });

  if (!fixture) {
    const list = (joined ?? []) as { id: string; first: string }[];
    const count = list.length;
    const sample = list
      .slice(0, 6)
      .map((p) => p.first)
      .join(", ");
    const canGenerate = count >= 2;
    return (
      <PremiumCard className="space-y-4 p-5">
        <div>
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
          <Zap aria-hidden className="h-3 w-3" strokeWidth={2.6} /> Fixtures
        </p>
          <h2 className="mt-1 font-display text-xl text-pearl">Generate teams</h2>
          <p className="mt-2 text-sm text-mist">
            Let ILWIR pick balanced teams — or split them yourself. Captains step up. No ego.
          </p>
          {!membershipResolved && (
            <p role="status" className="mt-2 text-xs text-mist">
              {membership.isError
                ? t("membership.statusBeforeFixtures")
                : t("membership.statusChecking")}
            </p>
          )}
          {/* Joined roster preview — host sees exactly who will be split. */}
          <div className="mt-3 rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-pearl">
            <p className="font-semibold">
              {count} joined
              {count > 0 ? `: ${sample}${count > 6 ? `, +${count - 6} more` : ""}` : ""}
            </p>
            <p className="mt-1 text-xs text-mist">
              Need at least 2 players to split teams. For 5v5 we recommend 10+, but you can generate
              with fewer to test.
            </p>
          </div>
        </div>
        <div
          className="grid gap-2 sm:grid-cols-3"
          role="group"
          aria-label="Fixture generation methods"
        >
          <GenButton
            label="Manual split"
            sub="You decide"
            icon={<Users className="h-4 w-4" />}
            onClick={() => requestGenerate("manual")}
            disabled={busy !== null || !canGenerate}
          />
          <GenButton
            label="Balanced shuffle"
            sub={canShuffle ? "ILWIR+" : "ILWIR+ unlocks"}
            icon={<Shuffle className="h-4 w-4" />}
            onClick={() => requestGenerate("balanced_shuffle")}
            disabled={busy !== null || !canShuffle || !canGenerate}
            locked={!canShuffle}
            ariaLabel={`Balanced shuffle${!canShuffle ? ", requires ILWIR+" : ""}`}
            glow="emerald"
          />
          <GenButton
            label="AI smart balance"
            sub={canAI ? "Pro" : "Pro+ unlocks"}
            icon={<DiamondIcon className="h-4 w-4" />}
            onClick={() => requestGenerate("ai_smart_balance")}
            disabled={busy !== null || !canAI || !canGenerate}
            locked={!canAI}
            ariaLabel={`AI smart balance${!canAI ? ", requires Pro+" : ""}`}
            glow="neon"
          />
        </div>
        {!canGenerate && (
          <p className="text-xs text-mist">
            Waiting for players to join — once 2+ players are in, the generate buttons will unlock.
          </p>
        )}
      </PremiumCard>
    );
  }

  const teams = ((data as any)?.teams ?? []) as any[];
  const bench = ((data as any)?.bench ?? []) as any[];
  const pending = ((data as any)?.allPending ?? []) as any[];

  async function handleMove(userId: string, toTeamId: string | null) {
    setBusy(`move:${userId}`);
    try {
      await reassignFn({
        data: {
          session_id: sessionId,
          fixture_id: fixture.id,
          user_id: userId,
          to_team_id: toTeamId,
        },
      });
      qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
    } catch {
      toast.error("Couldn't move player.");
    } finally {
      setBusy(null);
    }
  }

  async function handleAppoint(teamId: string, userId: string) {
    setBusy(`captain:${teamId}`);
    try {
      await captainFn({
        data: { session_id: sessionId, team_id: teamId, user_id: userId },
      });
      toast.success("Captain appointed.");
      qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
    } catch {
      toast.error("Couldn't appoint captain.");
    } finally {
      setBusy(null);
    }
  }

  async function handleDecide(requestId: string, decision: "approved" | "rejected") {
    setBusy(`decide:${requestId}`);
    try {
      await decideFn({ data: { request_id: requestId, decision } });
      qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-fixtures-audit", sessionId] });
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      if (msg.includes("ALREADY_DECIDED")) {
        toast.message("This request was already decided.", {
          description: "Refreshing latest state.",
        });
        qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
      } else {
        toast.error("Couldn't update request.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function renameTeam(teamId: string, current: string) {
    const next = window.prompt("Rename team", current);
    if (!next || next.trim() === "" || next === current) return;
    try {
      await supabase
        .from("session_teams")
        .update({ team_name: next.trim().slice(0, 40) })
        .eq("id", teamId);
      qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
    } catch {
      toast.error("Couldn't rename team.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-border bg-card/60 px-4 py-2">
        <div className="text-[11px] uppercase tracking-[0.22em] text-mist">
          Fixtures published · v{fixture.version}
        </div>
        <button
          type="button"
          onClick={() => requestGenerate("balanced_shuffle", true)}
          className="rounded-full border border-border bg-onyx px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-pearl hover:border-emerald-glow/60"
        >
          Regenerate
        </button>
      </div>

      {optimisticPublishing && (
        <div
          className="flex items-center gap-2 rounded-2xl border border-emerald-glow/40 bg-emerald-glow/10 px-4 py-2 text-[12px] text-emerald-glow"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Publishing teams… notifying squad.
        </div>
      )}

      {pending.length > 0 && (
        <PremiumCard
          className="space-y-2 border-amber-400/40 p-4"
          role="region"
          aria-labelledby="pending-switch-heading"
        >
          <h3
            id="pending-switch-heading"
            className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300"
          >
            Pending switch requests
          </h3>
          {pending.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-onyx/60 px-3 py-2"
            >
              <div className="min-w-0 text-sm text-pearl">
                <span className="font-semibold">
                  {r.requester_profile?.display_name ?? "Player"}
                </span>{" "}
                <span className="text-mist">→ {r.to_team?.name ?? "team"}</span>
                {r.reason && <div className="truncate text-[11px] text-mist">"{r.reason}"</div>}
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={busy === `decide:${r.id}`}
                  onClick={() => handleDecide(r.id, "approved")}
                  className="rounded-full bg-emerald-glow/20 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={busy === `decide:${r.id}`}
                  onClick={() => handleDecide(r.id, "rejected")}
                  className="rounded-full border border-border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-mist"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </PremiumCard>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {teams.map((t: any) => (
          <PremiumCard key={t.id} className="space-y-3 p-4" style={{ borderColor: t.color + "55" }}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: t.color }}
                  aria-hidden="true"
                />
                <h3 className="truncate font-display text-base text-pearl">{t.name}</h3>
                <button
                  type="button"
                  aria-label={`Rename ${t.name}`}
                  onClick={() => renameTeam(t.id, t.name)}
                  className="text-mist hover:text-pearl"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
              <span className="text-[10px] uppercase tracking-[0.18em] text-mist">
                {t.members.length} on roster
              </span>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-onyx/60 px-3 py-2">
              {t.captain_profile ? (
                <>
                  <AvatarTier
                    userId={t.captain_user_id}
                    avatarUrl={t.captain_profile.avatar_url}
                    displayName={t.captain_profile.display_name}
                    tier={(t.captain_profile.display_tier ?? "free") as any}
                    size={28}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm text-pearl">
                      <Crown className="h-3.5 w-3.5 text-gold" aria-label="Captain" />
                      <span className="truncate font-semibold">
                        {t.captain_profile.display_name}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-mist">No captain yet.</p>
              )}
            </div>

            <ul className="space-y-1.5">
              {t.members.map((m: any) => (
                <li
                  key={m.user_id}
                  className="flex items-center gap-2 rounded-lg bg-onyx/40 px-2 py-1.5"
                >
                  <AvatarTier
                    userId={m.user_id}
                    avatarUrl={m.profile?.avatar_url}
                    displayName={m.profile?.display_name}
                    tier={(m.profile?.display_tier ?? "free") as any}
                    size={26}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-pearl">
                    {m.profile?.display_name ?? "Player"}
                  </span>
                  <select
                    aria-label={`Move ${m.profile?.display_name ?? "player"}`}
                    value={t.id}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "__bench__") handleMove(m.user_id, null);
                      else if (v !== t.id) handleMove(m.user_id, v);
                    }}
                    className="rounded-md border border-border bg-onyx px-1.5 py-0.5 text-[10px] text-pearl"
                  >
                    {teams.map((opt: any) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                    <option value="__bench__">Bench</option>
                  </select>
                  {!m.is_captain && (
                    <button
                      type="button"
                      onClick={() => handleAppoint(t.id, m.user_id)}
                      aria-label={`Appoint captain ${m.profile?.display_name ?? "player"}`}
                      className="rounded-full border border-border px-2 py-0.5 text-[9px] uppercase tracking-[0.18em] text-mist hover:text-gold"
                    >
                      Captain
                    </button>
                  )}
                </li>
              ))}
              {t.members.length === 0 && (
                <li className="rounded-lg bg-onyx/40 px-2 py-2 text-[11px] text-mist">
                  Empty — move someone in.
                </li>
              )}
            </ul>
          </PremiumCard>
        ))}
      </div>

      {bench.length > 0 && (
        <PremiumCard className="space-y-2 p-4 opacity-90">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.22em] text-mist">Bench</h3>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {bench.map((m: any) => (
              <li
                key={m.user_id}
                className="flex items-center gap-2 rounded-lg bg-onyx/40 px-2 py-1.5"
              >
                <AvatarTier
                  userId={m.user_id}
                  avatarUrl={m.profile?.avatar_url}
                  displayName={m.profile?.display_name}
                  tier={(m.profile?.display_tier ?? "free") as any}
                  size={26}
                />
                <span className="min-w-0 flex-1 truncate text-sm text-pearl">
                  {m.profile?.display_name ?? "Player"}
                </span>
                <select
                  aria-label="Move from bench"
                  defaultValue="__bench__"
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v !== "__bench__") handleMove(m.user_id, v);
                  }}
                  className="rounded-md border border-border bg-onyx px-1.5 py-0.5 text-[10px] text-pearl"
                >
                  <option value="__bench__">Bench</option>
                  {teams.map((opt: any) => (
                    <option key={opt.id} value={opt.id}>
                      → {opt.name}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </PremiumCard>
      )}

      <AuditPanel entries={(auditData as any)?.entries ?? []} />
      <ConfirmPublishDialog
        state={confirm}
        busy={busy === "generate"}
        error={publishError}
        onCancel={() => {
          if (busy === "generate") return;
          setConfirm(null);
          setPublishError(null);
        }}
        onConfirm={runGenerate}
      />
    </div>
  );
}

function AuditPanel({ entries }: { entries: any[] }) {
  if (!entries || entries.length === 0) return null;
  return (
    <PremiumCard className="space-y-2 p-4">
      <div className="flex items-center gap-2">
        <History className="h-3.5 w-3.5 text-mist" aria-hidden="true" />
        <h3 className="text-[11px] font-bold uppercase tracking-[0.22em] text-mist">
          Activity log
        </h3>
      </div>
      <ol className="space-y-1.5" aria-label="Fixtures activity log">
        {entries.slice(0, 20).map((r) => (
          <li key={r.id} className="flex items-start gap-2 rounded-lg bg-onyx/40 px-2.5 py-1.5">
            <span className="mt-0.5 inline-block rounded-full bg-emerald-glow/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
              {r.field.replace(/^fixtures\./, "")}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] text-pearl">
                <span className="font-semibold">{r.actor?.display_name ?? "Someone"}</span>{" "}
                <span className="text-mist">— {r.summary}</span>
              </p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-mist">
                {new Date(r.created_at).toLocaleString()}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </PremiumCard>
  );
}

function ConfirmPublishDialog({
  state,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  state: { method: "manual" | "balanced_shuffle" | "ai_smart_balance"; regenerate: boolean } | null;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const open = state !== null;
  const methodLabel = useMemo(() => {
    if (!state) return "";
    return state.method === "manual"
      ? "Manual split"
      : state.method === "balanced_shuffle"
        ? "Balanced shuffle"
        : "AI smart balance";
  }, [state]);
  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onCancel() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {state?.regenerate ? "Regenerate fixtures?" : "Publish fixtures?"}
          </DialogTitle>
          <DialogDescription>
            {state?.regenerate
              ? `This replaces the current matchday squads using ${methodLabel}. Every joined player will be re-notified.`
              : `This publishes matchday squads using ${methodLabel} and notifies every joined player. You can still move players or rename teams afterwards.`}
            <span className="mt-2 block text-[11px] text-mist">
              Matchday squads are separate from the team sheet. Player positions on the pitch are
              not changed here.
            </span>
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p
            className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12px] text-red-300"
            role="alert"
          >
            {error}
          </p>
        )}
        <DialogFooter>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-full border border-border px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-mist disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex items-center gap-2 rounded-full bg-emerald-glow px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-60"
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />}
            {error ? "Retry" : state?.regenerate ? "Regenerate" : "Publish"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GenButton({
  label,
  sub,
  icon,
  onClick,
  disabled,
  locked,
  ariaLabel,
  glow,
}: {
  label: string;
  sub: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  locked?: boolean;
  ariaLabel?: string;
  glow?: "emerald" | "neon";
}) {
  const glowCls =
    glow === "neon"
      ? "shadow-[0_0_24px_-6px_rgba(16,185,129,0.6)] motion-safe:hover:shadow-[0_0_32px_-4px_rgba(16,185,129,0.9)]"
      : glow === "emerald"
        ? "motion-safe:hover:shadow-[0_0_24px_-6px_rgba(16,185,129,0.55)]"
        : "";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-disabled={disabled || undefined}
      aria-label={ariaLabel ?? label}
      className={`group relative flex flex-col items-start gap-1 rounded-2xl border border-border bg-gradient-onyx p-3 text-left transition focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-60 ${glowCls}`}
    >
      <div className="flex items-center gap-2 text-pearl">
        <span className="text-emerald-glow">{icon}</span>
        <span className="text-sm font-semibold">{label}</span>
        {locked && (
          <Lock
            className="h-3 w-3 text-gold motion-safe:drop-shadow-[0_0_6px_rgba(16,185,129,0.7)]"
            aria-hidden="true"
          />
        )}
      </div>
      <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">{sub}</span>
    </button>
  );
}
