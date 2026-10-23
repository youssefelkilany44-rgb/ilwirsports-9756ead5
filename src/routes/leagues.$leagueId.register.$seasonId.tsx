/**
 * Step 19 — 3-step team registration flow:
 *   1) Roster (team name)
 *   2) Code of Conduct gate (must agree)
 *   3) Confirm & submit
 *
 * Elite users get auto-confirm (priority slot). Free users see a Pro/Elite
 * upsell banner. Member fee discount badge surfaces tier savings inline.
 */
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { SignInToContinue } from "@/components/auth/SignInToContinue";
import { goBackOr } from "@/lib/safe-back";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Trophy, Crown, Shield, Check, Search, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  registerForLeagueSeason,
  searchTeamRegistrationCandidates,
  startLeagueTeamCheckout,
  getMyLeagueRegistration,
} from "@/lib/leagues.functions";
import { PendingEntryResume } from "@/components/competition/PendingEntryResume";
import { useUserId } from "@/hooks/use-user-id";
import { useMembership } from "@/hooks/use-membership";
import { useI18n } from "@/lib/i18n";
import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount";
import { CompetitiveHero } from "@/components/competitive/PremiumSurfaceKit";
import {
  CONDUCT_REQUIRED_CODE,
  DEFAULT_CONDUCT_MARKDOWN,
  expectedConductHash,
} from "@/lib/league-conduct";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { rosterRule } from "@/lib/roster-rules";

export const Route = createFileRoute("/leagues/$leagueId/register/$seasonId")({
  head: () => ({ meta: [{ title: "Register Team — ILWIR" }] }),
  component: RegisterSeason,
});

// FR-040 (T031): this used to be a second, private copy of the conduct text.
// Two copies means the player reads one thing and the server hashes another, so
// the default now lives in exactly one place — `src/lib/league-conduct.ts` —
// shared with the migration's own copy.
const DEFAULT_CONDUCT = DEFAULT_CONDUCT_MARKDOWN;

function RegisterSeason() {
  const { t } = useI18n();
  const { leagueId, seasonId } = Route.useParams();
  const navigate = useNavigate();
  const uid = useUserId();
  const { tier, isResolved, isError } = useMembership();
  const register = useServerFn(registerForLeagueSeason);
  const searchPlayers = useServerFn(searchTeamRegistrationCandidates);
  const startCheckout = useServerFn(startLeagueTeamCheckout);
  const pendingFn = useServerFn(getMyLeagueRegistration);
  const [resumeBusy, setResumeBusy] = useState(false);

  // T074 — an unpaid entry from an earlier visit gets a resume link instead
  // of a second registration (UNIQUE blocks re-entry while it stands).
  const { data: pendingEntry } = useQuery({
    queryKey: ["my-league-registration", seasonId],
    queryFn: () => pendingFn({ data: { season_id: seasonId } }),
    enabled: !!uid && !!seasonId,
  });
  const pending = (pendingEntry as { registration?: { team_id: string; status: string; created_at: string; amount_cents: number } | null } | undefined)?.registration ?? null;

  async function handleResume() {
    if (!pending || pending.status !== "pending_payment") return;
    setResumeBusy(true);
    try {
      const checkout = await startCheckout({ data: { team_id: pending.team_id } });
      if (checkout?.url) {
        window.location.href = checkout.url;
        return;
      }
      throw new Error("Could not start the payment. Try again.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setResumeBusy(false);
    }
  }

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [teamName, setTeamName] = useState("");
  const [playerQuery, setPlayerQuery] = useState("");
  const [selectedPlayers, setSelectedPlayers] = useState<
    Array<{ id: string; display_name: string | null; username: string | null }>
  >([]);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data: season } = useQuery({
    queryKey: ["league-season", seasonId],
    queryFn: async () => {
      const { data } = await supabase
        .from("league_seasons")
        .select("id, name, entry_fee_cents, max_teams, status, code_of_conduct_md, leagues:leagues(sport)")
        .eq("id", seasonId)
        .single();
      return data;
    },
  });

  // FR-040 (T031): the hash of the text this captain is reading, sent with the
  // registration so the server can prove they accepted what they were shown.
  const [conductHash, setConductHash] = useState<string>("");
  useEffect(() => {
    let live = true;
    expectedConductHash(season?.code_of_conduct_md).then((h) => {
      if (live) setConductHash(h);
    });
    return () => {
      live = false;
    };
  }, [season?.code_of_conduct_md]);
  const conduct = useMemo(
    () => (season?.code_of_conduct_md?.trim() || DEFAULT_CONDUCT) as string,
    [season?.code_of_conduct_md],
  );

  const isFree = !season?.entry_fee_cents;
  const membershipKnown = isResolved && tier !== null;
  const isElite = membershipKnown && tier === "elite";
  const showUpsell = membershipKnown && (tier === "free" || tier === "plus");
  const sport = (season?.leagues as any)?.sport ?? "football";
  const roster = rosterRule(sport);
  const rosterCount = selectedPlayers.length + 1;
  const rosterReady = rosterCount >= roster.min && rosterCount <= roster.max;

  const { data: playerResults = [], isFetching: searchingPlayers } = useQuery({
    queryKey: ["team-registration-player-search", playerQuery.trim()],
    queryFn: async () => {
      const res = await searchPlayers({ data: { q: playerQuery.trim() } });
      return res.players ?? [];
    },
    enabled: playerQuery.trim().length >= 2,
  });
  const availablePlayerResults = playerResults.filter(
    (candidate) => !selectedPlayers.some((selected) => selected.id === candidate.id),
  );

  async function handleSubmit() {
    if (!rosterReady) {
      toast.error(`${roster.sport} requires ${roster.min}–${roster.max} registered players.`);
      return;
    }
    setBusy(true);
    try {
      const res = await register({
        data: {
          season_id: seasonId,
          team_name: teamName.trim(),
          player_ids: selectedPlayers.map((player) => player.id),
          roster_size: rosterCount,
          payment_method: isFree ? "free" : "hitpay",
          conduct_version_hash: conductHash,
        },
      });
      // The paid HitPay rail promises a redirect. Keep that promise here — the
      // registration is already safely stored as pending_payment, so a failure
      // to reach HitPay costs the captain a retry, never their place.
      if (!isFree && res.status !== "confirmed") {
        const checkout = await startCheckout({ data: { team_id: res.team_id } });
        if (checkout?.url) {
          window.location.href = checkout.url;
          return;
        }
        throw new Error("Could not start the payment. Your team is saved — try paying again.");
      }
      const msg =
        res.status === "confirmed"
          ? res.priority_slot
            ? "Elite priority slot — you're in!"
            : "You're in!"
          : "Submitted — pending organizer approval";
      toast.success(msg);
      navigate({ to: "/leagues/$leagueId", params: { leagueId } });
    } catch (e) {
      const message = (e as Error).message ?? "";
      // FR-040 (T031): the raw refusal is `[conduct_required] ...`, which reads
      // like a bug to a captain. Same rule, said in words.
      if (message.includes(CONDUCT_REQUIRED_CODE)) {
        setStep(2);
        toast.error("Accept the current Code of Conduct to register.", {
          description: "The code was updated — re-read it and accept again.",
        });
      } else {
        toast.error(message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!uid) {
    return (
      <SignInToContinue message="Sign in to register a team." />
    );
  }
  if (!season) {
    return (
      <div className="min-h-screen grid place-items-center">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (!membershipKnown) {
    return (
      <div className="min-h-screen grid place-items-center p-6 text-center">
        <p role="status" className="max-w-sm text-sm text-muted-foreground">
          {isError ? t("membership.statusBeforeRegister") : t("membership.statusChecking")}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <CompetitiveHero
        eyebrow="⚡ Join Season"
        title={season.name}
        subtitle="Three steps. Code of conduct. Then you're in the ladder."
        tone="gold"
        rightSlot={
          <button
            onClick={() =>
              step === 1
                ? goBackOr(() => navigate({ to: "/leagues/$leagueId", params: { leagueId } }))
                : setStep((step - 1) as 1 | 2)
            }
            aria-label="Back"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-mist hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            <ArrowLeft className="size-4" />
          </button>
        }
      />

      {/* Progress */}
      <div className="px-4 mt-4 flex items-center gap-3">
        <div className="flex flex-1 gap-1.5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-1 flex-1 rounded-full ${n <= step ? "bg-gradient-to-r from-emerald-600 to-emerald-500" : "bg-white/10"}`}
            />
          ))}
        </div>
        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-mist tabular-nums">
          {step}/3
        </div>
      </div>

      {isElite && (
        <div className="mx-4 mt-4 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3 text-amber-100 text-xs inline-flex items-center gap-2">
          <Crown className="size-4" /> Elite priority slot — payment is still required for paid seasons.
        </div>
      )}

      {pending && (
        <div className="px-4 mt-4">
          <PendingEntryResume
            registration={{ status: pending.status, created_at: pending.created_at }}
            amountLabel={`RM ${(pending.amount_cents / 100).toFixed(2)}`}
            onResume={() => void handleResume()}
            busy={resumeBusy}
            dashboardHref={`/leagues/${leagueId}`}
            dashboardLabel="Back to league"
          />
        </div>
      )}

      {/* STEP 1: Roster */}
      {step === 1 && (
        <div className="px-4 mt-5 space-y-4">
          <div className="rounded-2xl border border-border bg-card/60 p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
              <Trophy className="size-4" /> Entry
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums">
              {isFree ? "Free" : `RM ${(season.entry_fee_cents / 100).toFixed(2)}`}
            </div>
            {!isFree && (
              <div className="mt-2">
                <MemberFeeDiscount feeCents={season.entry_fee_cents} />
              </div>
            )}
          </div>

          <label className="block">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">
              Team name
            </span>
            <input
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="e.g. Subang Strikers"
              className="mt-2 w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
            />
          </label>

          <div className="rounded-2xl border border-border bg-card/60 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-foreground">Registered roster</p>
                <p className="text-[11px] text-muted-foreground">
                  Select real ILWIR players. Your captain slot is included.
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  rosterReady
                    ? "bg-emerald-500/15 text-emerald-600"
                    : "bg-amber-500/15 text-amber-700"
                }`}
              >
                {rosterCount}/{roster.min} minimum
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
              <input
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                placeholder="Search by player name or @handle"
                aria-label="Search players for roster"
                className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm"
              />
            </div>

            {searchingPlayers && (
              <p role="status" className="text-xs text-muted-foreground">Searching players…</p>
            )}
            {!searchingPlayers && playerQuery.trim().length >= 2 && availablePlayerResults.length === 0 && (
              <p className="text-xs text-muted-foreground">No eligible players found.</p>
            )}
            {availablePlayerResults.length > 0 && (
              <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-border p-1">
                {availablePlayerResults.map((player) => (
                  <button
                    key={player.id}
                    type="button"
                    onClick={() => {
                      if (rosterCount >= roster.max) {
                        toast.error(`${roster.sport} allows at most ${roster.max} players.`);
                        return;
                      }
                      setSelectedPlayers((current) => [...current, player]);
                    }}
                    className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-muted"
                  >
                    <span className="text-sm font-medium">
                      {player.display_name || player.username || "ILWIR player"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {player.username ? `@${player.username}` : "Add"}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {selectedPlayers.length > 0 && (
              <div className="flex flex-wrap gap-2" aria-label="Selected roster players">
                {selectedPlayers.map((player) => (
                  <span
                    key={player.id}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-3 text-xs"
                  >
                    {player.display_name || player.username || "ILWIR player"}
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPlayers((current) => current.filter((item) => item.id !== player.id))
                      }
                      aria-label={`Remove ${player.display_name || player.username || "player"}`}
                      className="grid size-7 place-items-center rounded-full hover:bg-muted"
                    >
                      <X className="size-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {showUpsell && !isFree && (
            <Link
              to={"/membership" as never}
              className="block rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/15 to-amber-500/5 p-4"
            >
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                <DiamondIcon className="size-3" /> Member perks
              </div>
              <p className="text-sm text-pearl mt-1">
                Pro saves <b>10%</b> · Elite saves <b>25%</b> + priority slot + Featured badge.
              </p>
            </Link>
          )}

          <button
            onClick={() => {
              if (teamName.trim().length < 2) return toast.error("Team name required");
              if (!rosterReady) {
                return toast.error(`${roster.sport} requires ${roster.min}–${roster.max} registered players.`);
              }
              setStep(2);
            }}
            className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold"
          >
            Continue
          </button>
        </div>
      )}

      {/* STEP 2: Code of Conduct */}
      {step === 2 && (
        <div className="px-4 mt-5 space-y-4">
          <div className="rounded-2xl border border-border bg-card/60 p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
              <Shield className="size-4" /> Code of Conduct
            </div>
            <pre className="mt-3 whitespace-pre-wrap text-sm text-pearl/90 font-sans leading-relaxed">
              {conduct}
            </pre>
          </div>
          <label className="flex items-start gap-3 rounded-2xl border border-border bg-card/40 p-3">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-1 size-4 accent-primary"
            />
            <span className="text-sm">
              I agree on behalf of my team to follow this Code of Conduct.
            </span>
          </label>
          <button
            onClick={() => setStep(3)}
            disabled={!agreed}
            className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold disabled:opacity-50"
          >
            Continue
          </button>
        </div>
      )}

      {/* STEP 3: Confirm + Payment */}
      {step === 3 && (
        <div className="px-4 mt-5 space-y-4">
          <div className="rounded-2xl border border-border bg-card/60 p-4 space-y-2">
            <Row label="Team" value={teamName} />
            <Row label="Season" value={season.name} />
            <Row
              label="Entry"
              value={isFree ? "Free" : `RM ${(season.entry_fee_cents / 100).toFixed(2)}`}
            />
            <Row label="Roster" value={`${rosterCount} registered players`} />
            <Row label="Code of Conduct" value="Agreed" />
            {isElite && <Row label="Priority" value="Elite queue priority (payment still required)" />}
          </div>

          {!isFree && (
            <>
              {!isFree && (
                <div className="rounded-2xl border border-border bg-card/40 p-3">
                  <MemberFeeDiscount feeCents={season.entry_fee_cents} />
                </div>
              )}
              {showUpsell && (
                <Link
                  to={"/membership" as never}
                  className="block rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/15 to-amber-500/5 p-3 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-[0.22em] text-gold">
                    <DiamondIcon className="size-3" /> Save on entry
                  </span>
                  <p className="mt-1 text-pearl/90">
                    Pro saves 10% · Elite saves 25% + priority slot.
                  </p>
                </Link>
              )}
              <div className="space-y-3">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Payment method
                </div>
                <div className="rounded-xl border border-primary bg-primary/10 p-3 text-sm">
                  <div className="font-medium">Card / FPX / DuitNow</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    Secure checkout · confirms your place instantly
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  You'll be redirected to HitPay after submitting.
                </p>
              </div>
            </>
          )}

          <button
            onClick={handleSubmit}
            // W4: no submit until conductHash is computed, so the registration never goes out with an empty hash.
            disabled={busy || !conductHash}
            className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            {isFree || isElite ? "Register team" : "Submit registration"}
          </button>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
