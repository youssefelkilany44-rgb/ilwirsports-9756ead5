import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { registerForLeagueSeason } from "@/lib/leagues.functions";
import { useUserId } from "@/hooks/use-user-id";
import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount";

export const Route = createFileRoute("/leagues/$leagueId/register/$seasonId")({
  head: () => ({ meta: [{ title: "Register Team — ILWIR" }] }),
  component: RegisterSeason,
});

function RegisterSeason() {
  const { leagueId, seasonId } = Route.useParams();
  const navigate = useNavigate();
  const uid = useUserId();
  const register = useServerFn(registerForLeagueSeason);

  const [teamName, setTeamName] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: season } = useQuery({
    queryKey: ["league-season", seasonId],
    queryFn: async () => {
      const { data } = await supabase
        .from("league_seasons")
        .select("id, name, entry_fee_cents, max_teams, status")
        .eq("id", seasonId)
        .single();
      return data;
    },
  });

  const isFree = !season?.entry_fee_cents;

  async function handleSubmit() {
    if (teamName.trim().length < 2) {
      toast.error("Team name required");
      return;
    }
    setBusy(true);
    try {
      const res = await register({
        data: { season_id: seasonId, team_name: teamName.trim() },
      });
      toast.success(
        res.status === "confirmed" ? "You're in!" : "Submitted — pending organizer approval",
      );
      navigate({ to: "/leagues/$leagueId", params: { leagueId } });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!uid) {
    return (
      <div className="min-h-screen grid place-items-center p-6 text-center">
        <div>
          <p className="text-sm text-muted-foreground mb-3">Sign in to register a team.</p>
          <Link to="/auth" className="text-primary text-sm font-medium">Sign in</Link>
        </div>
      </div>
    );
  }
  if (!season) {
    return (
      <div className="min-h-screen grid place-items-center">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-24">
      <div className="px-4 pt-6 flex items-center gap-3">
        <button onClick={() => history.back()} className="p-2 -ml-2">
          <ArrowLeft className="size-5" />
        </button>
        <div>
          <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">League season</p>
          <h1 className="text-xl font-semibold">{season.name}</h1>
        </div>
      </div>

      <div className="px-4 mt-6 space-y-5">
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
          <span className="text-xs uppercase tracking-wider text-muted-foreground">Team name</span>
          <input
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="e.g. Subang Strikers"
            className="mt-2 w-full rounded-xl bg-background border border-border px-4 py-3 text-sm"
          />
        </label>

        <button
          onClick={handleSubmit}
          disabled={busy}
          className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {isFree ? "Register team" : "Submit registration"}
        </button>
      </div>
    </div>
  );
}
