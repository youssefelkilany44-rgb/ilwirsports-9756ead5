/**
 * YourTeamCallout — player-facing surface on sessions.$sessionId.
 *
 * Renders when fixtures are published for the session. Shows the player's
 * team color, captain, teammates row, and a "{t("sd.team.switch")}" sheet. Also acts
 * as the captain inbox: any team the user captains surfaces pending switch
 * requests with Approve / Reject controls.
 *
 * If the player is on bench, shows a softer "rotation" variant.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Crown, Shield, ShieldCheck, X } from "lucide-react";
import { AvatarTier } from "@/components/identity/AvatarTier";
import { PremiumCard } from "@/components/ui/ilwir/PremiumCard";
import { useSessionLineupQuery } from "@/components/lineup/SessionLineupBlock";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import {
  getSessionFixturesSnapshot,
  requestTeamSwitch,
  decideTeamSwitch,
  withdrawTeamSwitchRequest,
} from "@/lib/session-fixtures.functions";
import { useI18n } from "@/lib/i18n";

type Props = {
  sessionId: string;
  meId: string | null | undefined;
};

export default function YourTeamCallout({ sessionId, meId }: Props) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const snapshotFn = useServerFn(getSessionFixturesSnapshot);
  const requestFn = useServerFn(requestTeamSwitch);
  const decideFn = useServerFn(decideTeamSwitch);
  const withdrawFn = useServerFn(withdrawTeamSwitchRequest);

  const { data } = useQuery({
    queryKey: ["session-fixtures", sessionId],
    queryFn: () => snapshotFn({ data: { session_id: sessionId } }) as any,
    // The snapshot is read through an auth-only server fn; without a signed-in
    // viewer (meId null) it 401ed for signed-out visitors on the session page.
    enabled: !!sessionId && !!meId,
  });

  // The team sheet (lineup) and fixtures are two different records. Before the
  // host publishes fixtures this callout used to claim "Teams not set yet" even
  // when the player was already on the pitch — two sources of truth disagreeing
  // on screen. Same query key as SessionLineupBlock, so this costs no request.
  const lineupQuery = useSessionLineupQuery(sessionId, meId ?? null);

  useEffect(() => {
    const invalidate = () => qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
    const tables = [
      "session_fixtures",
      "session_teams",
      "session_team_members",
      "session_team_switch_requests",
    ];
    const cleanup = createSafeChannel(`session-fixtures-player:${sessionId}`, (ch) => {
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

  const [sheetOpen, setSheetOpen] = useState(false);
  const [targetTeamId, setTargetTeamId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const fixture = (data as any)?.fixture ?? null;
  const teams = (((data as any)?.teams ?? []) as any[]) || [];
  const bench = (((data as any)?.bench ?? []) as any[]) || [];
  const captainPending = (((data as any)?.captainPending ?? []) as any[]) || [];
  const myPendingSwitch = (data as any)?.myPendingSwitch ?? null;

  const myTeam = useMemo(
    () => teams.find((t: any) => t.members.some((m: any) => m.user_id === meId)),
    [teams, meId],
  );
  // The team sheet is the surface the player can see and edit; fixtures are the
  // host's matchday squads. When both exist the header follows the team sheet,
  // and any disagreement is stated instead of silently showing two answers.
  const lineupTeamForMe = useMemo(() => {
    const data = lineupQuery.data;
    const view = data?.kind === "member" ? data.view : null;
    if (!view?.enabled) return null;
    const spot = view.mySpot;
    if (!spot) return null;
    return view.teams.find((t) => t.index === spot.teamIndex) ?? null;
  }, [lineupQuery.data]);
  const headerTeam = lineupTeamForMe ?? myTeam;
  const fixtureTeamDiffers =
    !!lineupTeamForMe && !!myTeam && lineupTeamForMe.name !== myTeam.name;
  const onBench = !myTeam && bench.some((b) => b.user_id === meId);

  // Pre-fixture teaching line — players always know where to look so they
  // don't ping the host with "what team am I on?". Renders prominently
  // under the live strip until the host publishes fixtures.
  if (!fixture) {
    const data = lineupQuery.data;
    const lineup = data?.kind === "member" ? data.view : null;
    const mySpot = lineup?.enabled ? lineup.mySpot : null;
    const lineupTeam = mySpot
      ? lineup?.teams.find((t) => t.index === mySpot.teamIndex) ?? null
      : null;

    if (mySpot && lineupTeam) {
      return (
        <div className="rounded-2xl border border-emerald-core/30 bg-emerald-core/5 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
            {t("sd.team.title")}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span
              aria-hidden
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: lineupTeam.color }}
            />
            <p className="font-display text-base font-semibold text-pearl">{lineupTeam.name}</p>
            <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-mist">
              {mySpot.slot}
            </span>
          </div>
          <p className="mt-1 text-xs text-mist">
            {t("sd.team.subtitle")}
          </p>
        </div>
      );
    }

    if (lineup?.enabled) {
      return (
        <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-pearl">
          <p className="font-display text-base font-semibold">{t("yt.title")}</p>
          <p className="mt-1 text-xs text-mist">
            {t("yt.noSpot")}
          </p>
        </div>
      );
    }

    return (
      <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-pearl">
        <p className="font-display text-base font-semibold">{t("yt.title")}</p>
        <p className="mt-1 text-xs text-mist">
          {t("yt.notSet")}
        </p>
      </div>
    );
  }
  if (!myTeam && !onBench && captainPending.length === 0) return null;

  async function handleRequestSwitch() {
    if (!targetTeamId) return;
    setBusy("request");
    try {
      await requestFn({
        data: {
          session_id: sessionId,
          fixture_id: fixture.id,
          to_team_id: targetTeamId,
          reason: reason.trim() || undefined,
        },
      });
      toast.success("Switch requested — captain notified.");
      setSheetOpen(false);
      setReason("");
      setTargetTeamId(null);
      qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
    } catch {
      toast.error("Couldn't send request.");
    } finally {
      setBusy(null);
    }
  }

  async function handleWithdraw() {
    if (!myPendingSwitch) return;
    setBusy("withdraw");
    try {
      await withdrawFn({ data: { request_id: myPendingSwitch.id } });
      qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
    } catch {
      toast.error("Couldn't withdraw.");
    } finally {
      setBusy(null);
    }
  }

  async function handleDecide(requestId: string, decision: "approved" | "rejected") {
    setBusy(`decide:${requestId}`);
    try {
      await decideFn({ data: { request_id: requestId, decision } });
      qc.invalidateQueries({ queryKey: ["session-fixtures", sessionId] });
    } catch {
      toast.error("Couldn't update request.");
    } finally {
      setBusy(null);
    }
  }

  const captainName = myTeam?.captain_profile?.display_name ?? null;
  const captainTier = myTeam?.captain_profile?.display_tier ?? "free";
  const isEliteCaptain = captainTier === "elite";

  return (
    <div className="space-y-3">
      {myTeam && (
        <PremiumCard
          className={`relative space-y-3 overflow-hidden p-4 ${isEliteCaptain ? "border-gold/60" : ""}`}
          style={{ borderColor: isEliteCaptain ? undefined : myTeam.color + "66" }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-30 blur-3xl"
            style={{ background: headerTeam?.color ?? myTeam.color }}
          />
          <div className="relative">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
              <Shield className="h-3 w-3" aria-hidden /> You're on
            </p>
            <h3 className="font-display text-2xl text-pearl">
              {headerTeam?.name ?? myTeam.name}
            </h3>
            {fixtureTeamDiffers && (
              <p className="mt-0.5 text-[11px] text-mist">
                Team sheet and matchday squad differ — the sheet above is yours; your host
                finalises matchday squads.
              </p>
            )}
          </div>

          {myTeam.captain_profile && (
            <div className="relative flex items-center gap-2 rounded-xl border border-border/60 bg-onyx/60 px-3 py-2">
              <AvatarTier
                userId={myTeam.captain_user_id}
                avatarUrl={myTeam.captain_profile.avatar_url}
                displayName={myTeam.captain_profile.display_name}
                tier={captainTier as any}
                size={32}
              />
              <div className="flex min-w-0 items-center gap-1.5 text-sm text-pearl">
                <Crown className="h-3.5 w-3.5 text-gold" aria-label="Captain" />
                <span className="truncate font-semibold">Captain: {captainName}</span>
              </div>
            </div>
          )}

          <div className="relative flex gap-2 overflow-x-auto pb-1">
            {myTeam.members
              .filter((m: any) => m.user_id !== meId)
              .map((m: any) => (
                <div key={m.user_id} className="flex flex-col items-center gap-1">
                  <AvatarTier
                    userId={m.user_id}
                    avatarUrl={m.profile?.avatar_url}
                    displayName={m.profile?.display_name}
                    tier={(m.profile?.display_tier ?? "free") as any}
                    size={32}
                  />
                  <span className="max-w-[60px] truncate text-[10px] text-mist">
                    {m.profile?.display_name?.split(" ")[0] ?? "—"}
                  </span>
                </div>
              ))}
          </div>

          <div className="relative flex items-center justify-between gap-2">
            {myPendingSwitch ? (
              <div className="flex flex-1 items-center justify-between gap-2 rounded-xl bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200">
                <span>Pending — sent to captain</span>
                <button
                  type="button"
                  onClick={handleWithdraw}
                  disabled={busy === "withdraw"}
                  className="rounded-full border border-amber-300/40 px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-amber-200"
                >
                  Withdraw
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="rounded-full border border-border bg-onyx/60 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist hover:border-emerald-glow/60 hover:text-pearl focus-visible:ring-2 focus-visible:ring-emerald-glow"
              >
                {t("sd.team.switch")}
              </button>
            )}
          </div>
        </PremiumCard>
      )}

      {onBench && !myTeam && (
        <PremiumCard className="p-4">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
            <Shield className="h-3 w-3" aria-hidden /> You're on bench
          </p>
          <p className="mt-1 text-sm text-mist">Captain will rotate you in. Stay ready.</p>
        </PremiumCard>
      )}

      {captainPending.length > 0 && (
        <PremiumCard
          className="space-y-2 border-emerald-glow/40 p-4"
          role="region"
          aria-labelledby="captain-inbox-heading"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-glow" aria-hidden="true" />
            <h3
              id="captain-inbox-heading"
              className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
            >
              {t("sd.team.captainInbox")}
            </h3>
          </div>
          {captainPending.map((r: any) => (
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

      {sheetOpen && myTeam && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("sd.team.switchAria")}
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 motion-safe:animate-in motion-safe:fade-in"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-gradient-onyx p-5 shadow-emerald-soft"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h4 className="font-display text-lg text-pearl">{t("sd.team.switch")}</h4>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSheetOpen(false)}
                className="text-mist"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              {teams
                .filter((t: any) => t.id !== myTeam.id)
                .map((t: any) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTargetTeamId(t.id)}
                    aria-pressed={targetTeamId === t.id}
                    className={`flex w-full items-center justify-between rounded-2xl border px-3 py-2 text-left ${targetTeamId === t.id ? "border-emerald-glow bg-emerald-glow/10" : "border-border bg-onyx/60"}`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: t.color }}
                        aria-hidden="true"
                      />
                      <span className="text-sm text-pearl">{t.name}</span>
                    </span>
                    <span className="text-[10px] text-mist">{t.members.length} players</span>
                  </button>
                ))}
            </div>
            <label className="mt-3 block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              Optional: why?
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 140))}
              rows={2}
              className="mt-1 w-full rounded-xl border border-border bg-onyx/60 p-2 text-sm text-pearl placeholder:text-mist focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
              placeholder="Stack a workrate side, balance levels…"
            />
            <button
              type="button"
              disabled={!targetTeamId || busy === "request"}
              onClick={handleRequestSwitch}
              className="mt-3 w-full rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-50"
            >
              Send request
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
