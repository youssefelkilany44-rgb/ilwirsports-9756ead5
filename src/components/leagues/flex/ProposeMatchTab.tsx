/**
 * ProposeMatchTab — pick an opponent in your division, propose a match.
 * Calls proposeFlexMatch; on success links to the opened DM thread + match
 * detail. Handles anti-grinding cap gracefully. Doubles leagues pick all four
 * players: your partner, the opponent, and the opponent's partner (Phase C).
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link, useNavigate } from "@tanstack/react-router";
import { Loader2, Swords, MessageCircle, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { asDisplayTier } from "@/components/identity/AvatarTier";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { proposeFlexMatch } from "@/lib/flex-leagues.functions";
import { useUserId } from "@/hooks/use-user-id";
import { toast } from "sonner";
import { getPublicFlexPlayers } from "@/lib/public-flex-players";

type Player = {
  user_id: string;
  rating: number;
  profile: {
    display_name: string | null;
    avatar_url: string | null;
    display_tier: string | null;
  } | null;
};

export function ProposeMatchTab({
  seasonId,
  divisionId,
  leagueId,
  isDoubles,
}: {
  seasonId: string | null;
  divisionId: string | null;
  leagueId: string;
  isDoubles: boolean;
}) {
  const me = useUserId();
  const navigate = useNavigate();
  const proposeFn = useServerFn(proposeFlexMatch);
  const fetchPublicFlexPlayers = useServerFn(getPublicFlexPlayers);

  const [opponent, setOpponent] = useState<Player | null>(null);
  // Doubles only: my partner and the opponent's partner.
  const [partner, setPartner] = useState<Player | null>(null);
  const [opponentPartner, setOpponentPartner] = useState<Player | null>(null);
  const [scheduledAt, setScheduledAt] = useState<string>("");
  const [deuce, setDeuce] = useState<"itf" | "three_point" | "sudden_death">("itf");
  const [submitting, setSubmitting] = useState(false);

  const { data: players = [], isLoading } = useQuery({
    queryKey: ["flex-division-players", seasonId, divisionId],
    enabled: !!seasonId,
    queryFn: async (): Promise<Player[]> => {
      if (!seasonId) return [];
      const publicPlayers = await fetchPublicFlexPlayers({ data: { seasonId } });
      const rows = publicPlayers.filter(
        (row) => row.status === "active" && (!divisionId || row.division_id === divisionId),
      );
      const ids = (rows ?? []).map((r: any) => r.user_id).filter((id: string) => id !== me);
      if (!ids.length) return [];
      const pm: Record<string, any> = {};
      rows.forEach((p) => {
        pm[p.user_id] = {
          display_name: p.display_name,
          avatar_url: p.avatar_url,
          display_tier: p.display_tier,
        };
      });
      return (rows ?? [])
        .filter((r: any) => r.user_id !== me)
        .map((r: any) => ({
          user_id: r.user_id,
          rating: r.rating ?? 1500,
          profile: pm[r.user_id] ?? null,
        }));
    },
  });

  const submit = async () => {
    if (!seasonId || !opponent) return;
    if (isDoubles && (!partner || !opponentPartner)) return;
    setSubmitting(true);
    try {
      const res = await proposeFn({
        data: {
          season_id: seasonId,
          opponent_user_id: opponent.user_id,
          partner_user_id: isDoubles ? (partner?.user_id ?? null) : null,
          partner_opponent_user_id: isDoubles ? (opponentPartner?.user_id ?? null) : null,
          scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
          deuce_format: deuce,
        },
      });
      toast.success("Match proposed", { description: "We've opened a DM so you can coordinate." });
      const matchId = (res as any)?.matchId;
      if (matchId) {
        navigate({
          to: "/flexmatch/$leagueId/$matchId",
          params: { leagueId, matchId },
        });
      }
    } catch (e: any) {
      const msg = e?.message || "";
      if (msg.includes("anti_grinding_cap_reached")) {
        toast.error("Match cap reached", {
          description:
            "You've already played the maximum allowed matches against this opponent this window. Try a different player.",
        });
      } else if (msg.includes("cannot_play_self")) {
        toast.error("Pick a different player.");
      } else if (msg.includes("doubles_needs_both_partners")) {
        toast.error("Doubles needs four players — pick your partner and theirs.");
      } else if (msg.includes("doubles_players_must_differ")) {
        toast.error("Each of the four doubles players must be a different person.");
      } else if (msg.includes("players_not_in_season")) {
        toast.error("That player isn't in this season yet.");
      } else {
        toast.error("Could not propose match", { description: msg || "Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!seasonId) {
    return (
      <div className="px-4 mt-5 text-sm text-muted-foreground rounded-2xl border border-border bg-card/40 p-6 text-center">
        Pick an active season above to propose a match.
      </div>
    );
  }

  return (
    <div className="px-4 mt-5 space-y-4">
      <p className="text-xs text-muted-foreground leading-relaxed">
        {isDoubles
          ? "Doubles: pick your partner, then the pair you want to play."
          : "Challenge another player in your division."}{" "}
        We'll open a DM thread so you can coordinate time and venue.
      </p>

      {isDoubles ? (
        <>
          <Section title="1. Your partner">
            <PlayerPicker
              players={players}
              isLoading={isLoading}
              selected={partner}
              taken={[opponent?.user_id, opponentPartner?.user_id]}
              onPick={setPartner}
              testId="pick-partner"
            />
          </Section>
          <Section title="2. Opponent">
            <PlayerPicker
              players={players}
              isLoading={isLoading}
              selected={opponent}
              taken={[partner?.user_id, opponentPartner?.user_id]}
              onPick={setOpponent}
              testId="pick-opponent"
            />
          </Section>
          <Section title="3. Opponent's partner">
            <PlayerPicker
              players={players}
              isLoading={isLoading}
              selected={opponentPartner}
              taken={[partner?.user_id, opponent?.user_id]}
              onPick={setOpponentPartner}
              testId="pick-opponent-partner"
            />
          </Section>
          {players.length > 0 && players.length < 3 && (
            <p className="text-[11px] text-amber-200/90">
              Doubles needs at least three other players in your division. Invite friends to join.
            </p>
          )}
        </>
      ) : (
        <Section title="1. Pick opponent">
          <PlayerPicker
            players={players}
            isLoading={isLoading}
            selected={opponent}
            taken={[]}
            onPick={setOpponent}
            testId="pick-opponent"
          />
        </Section>
      )}

      <Section title={isDoubles ? "4. When" : "2. When"}>
        <input
          type="datetime-local"
          value={scheduledAt}
          onChange={(e) => setScheduledAt(e.target.value)}
          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
        />
        <p className="text-[11px] text-muted-foreground mt-1.5">
          Optional — you can also agree the time in chat.
        </p>
      </Section>

      <Section title={isDoubles ? "5. Deuce format" : "3. Deuce format"}>
        {/* One row per format: the rule is what a player needs, and it does not
            fit in a 3-across grid on a phone. */}
        <div className="space-y-1.5">
          {(
            [
              ["itf", "ITF Standard", "Win the game by two clear points."],
              ["three_point", "3-Point Deuce", "Deciding point after the first deuce — receiver picks the side."],
              ["sudden_death", "Sudden Death", "Golden point: the first deuce decides the game."],
            ] as const
          ).map(([k, l, rule]) => (
            <button
              key={k}
              onClick={() => setDeuce(k)}
              aria-pressed={deuce === k}
              className={`w-full rounded-xl border px-3 py-2 text-left ${
                deuce === k
                  ? "border-primary bg-primary/10"
                  : "border-border"
              }`}
            >
              <div
                className={`text-[12px] font-semibold ${
                  deuce === k ? "text-primary" : "text-foreground"
                }`}
              >
                {l}
              </div>
              <div className="text-[10px] leading-snug text-muted-foreground">{rule}</div>
            </button>
          ))}
        </div>
      </Section>

      <div className="rounded-xl border border-amber-400/30 bg-amber-500/[0.06] p-3 text-[11px] text-amber-200/90 flex gap-2">
        <AlertTriangle className="size-4 shrink-0 mt-0.5" />
        <span>
          We cap repeat matches against the same opponent to keep the ladder honest. If you've
          already played them recently this season, propose a different opponent.
        </span>
      </div>

      <button
        onClick={submit}
        disabled={!opponent || (isDoubles && (!partner || !opponentPartner)) || submitting}
        className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground py-3 text-sm font-semibold disabled:opacity-50"
      >
        {submitting ? <Loader2 className="size-4 animate-spin" /> : <Swords className="size-4" />}
        Propose match
      </button>

      {opponent && (
        <Link
          to="/dm/$userId"
          params={{ userId: opponent.user_id }}
          className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-border py-2.5 text-xs text-muted-foreground"
        >
          <MessageCircle className="size-3.5" /> Or open chat first
        </Link>
      )}
    </div>
  );
}

function PlayerPicker({
  players,
  isLoading,
  selected,
  taken,
  onPick,
  testId,
}: {
  players: Player[];
  isLoading: boolean;
  selected: Player | null;
  taken: Array<string | undefined>;
  onPick: (p: Player) => void;
  testId: string;
}) {
  if (isLoading) {
    return (
      <div role="status" aria-label="Loading players" className="space-y-2">
        <div className="h-10 rounded-xl border border-white/8 bg-white/[0.04] motion-safe:animate-pulse motion-reduce:animate-none" />
        <div className="h-10 rounded-xl border border-white/8 bg-white/[0.04] motion-safe:animate-pulse motion-reduce:animate-none" />
        <span className="sr-only">Loading players…</span>
      </div>
    );
  }
  if (players.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
        No other players in your division yet. Invite friends to join — proposals open up as
        soon as a second player registers.
      </div>
    );
  }
  return (
    <div data-testid={testId} className="grid grid-cols-1 gap-1.5 max-h-72 overflow-y-auto pr-1">
      {players.map((p) => {
        const tier = asDisplayTier(p.profile?.display_tier ?? "free");
        const isSelected = selected?.user_id === p.user_id;
        const isTaken = !isSelected && taken.includes(p.user_id);
        return (
          <button
            key={p.user_id}
            type="button"
            disabled={isTaken}
            aria-pressed={isSelected}
            onClick={() => onPick(p)}
            className={`flex min-h-[44px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors disabled:opacity-40 ${
              isSelected
                ? "border-primary bg-primary/10"
                : "border-border bg-card/40 hover:border-primary/40"
            }`}
          >
            <PlayerChip
              userId={p.user_id}
              avatarUrl={p.profile?.avatar_url ?? null}
              displayName={p.profile?.display_name ?? "Player"}
              tier={tier}
              size="sm"
              noOpen
              subline={`Rating ${Math.round(p.rating)}`}
              className="flex-1 min-w-0"
            />
            {isSelected && (
              <span className="text-[10px] uppercase tracking-wider text-primary font-semibold">
                Picked
              </span>
            )}
            {isTaken && (
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Taken
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground font-semibold">
        {title}
      </div>
      {children}
    </div>
  );
}
