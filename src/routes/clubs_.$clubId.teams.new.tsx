import { createFileRoute, useNavigate, useParams, Link } from "@tanstack/react-router";
import { useEffect, useState, useMemo } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Trophy, Shield, Loader2, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { reportClientError } from "@/lib/error-reporter";
import { supabase } from "@/integrations/supabase/client";
import { requireAuthClient } from "@/lib/require-auth-client";
import { expectedConductHash } from "@/lib/league-conduct";
import { registerForLeagueSeason } from "@/lib/leagues.functions";
import { getClubDetail } from "@/lib/clubs.functions";
import { CompletionScene } from "@/components/ui/ilwir";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { BackButton } from "@/components/navigation/BackButton";
import { useMembership } from "@/hooks/use-membership";
import { useI18n } from "@/lib/i18n";
import { useUserId } from "@/hooks/use-user-id";
import { useAuth } from "@/lib/auth";
import { WizardShell } from "@/lib/wizard/WizardShell";
import { useWizardDraft } from "@/lib/wizard/use-wizard-draft";
import { teamDraftSchema, type TeamDraft } from "@/lib/team-wizard.schema";
import {
  createTeamWizardSteps,
  type EligibleSeason,
  type TeamRosterCandidate,
} from "@/components/clubs/team-wizard-steps";

export const Route = createFileRoute("/clubs_/$clubId/teams/new")({
  beforeLoad: async ({ location }) => requireAuthClient({ from: location.href }),
  head: () => ({ meta: [{ title: "Create Team — ILWIR" }] }),
  component: () => (
    <FeatureGate feature="clubs">
      <NewClubTeamPage />
    </FeatureGate>
  ),
});

function NewClubTeamPage() {
  const { t } = useI18n();
  const { clubId } = useParams({ from: "/clubs_/$clubId/teams/new" as any }) as { clubId: string };
  const navigate = useNavigate();
  const registerSeason = useServerFn(registerForLeagueSeason);
  const getClub = useServerFn(getClubDetail);

  const { step, data, update, next, back, resume, complete } = useWizardDraft<TeamDraft>(
    "team_creation",
    teamDraftSchema,
  );

  const [submitting, setSubmitting] = useState(false);
  const [completion, setCompletion] = useState<{ id: string; name: string } | null>(null);

  const membership = useMembership();
  const tier = membership.tier ?? "free";
  const uid = useUserId();
  const { user } = useAuth();
  const userName = user?.user_metadata?.full_name || user?.email || "Captain";

  // Resume server-persisted draft on mount (FR-119b)
  useEffect(() => {
    resume().catch((err: unknown) => {
      void reportClientError({
        source: "clubs.team.new.resumeDraft",
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      });
      toast.error("Could not load your saved draft. Starting with a fresh form.");
    });
  }, [resume]);

  // Query club details
  const { data: clubDetail, isLoading: clubLoading } = useQuery({
    queryKey: ["club-detail-for-team", clubId],
    queryFn: async () => {
      const res: any = await getClub({ data: { id: clubId } });
      return res;
    },
    enabled: !!clubId,
  });

  const club = clubDetail?.club;

  // Query eligible open league seasons (T128)
  const { data: seasons = [], isLoading: seasonsLoading } = useQuery<EligibleSeason[]>({
    queryKey: ["open-league-seasons-for-team", club?.sport?.slug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("league_seasons")
        .select(
          "id, name, status, entry_fee_cents, max_teams, currency, code_of_conduct_md, league:leagues(id, name, sport, format, city, currency)",
        )
        .eq("status", "open");

      if (error || !data) return [];

      return (data as any[]).map((row) => ({
        id: row.id,
        name: row.name,
        status: row.status,
        entry_fee_cents: row.entry_fee_cents,
        max_teams: row.max_teams,
        currency: row.currency,
        code_of_conduct_md: (row.code_of_conduct_md ?? null) as string | null,
        league: {
          id: row.league?.id ?? "",
          name: row.league?.name ?? "League",
          sport: row.league?.sport ?? "football",
          format: row.league?.format ?? "team",
          city: row.league?.city ?? null,
          currency: row.league?.currency ?? "MYR",
        },
      }));
    },
  });

  // FR-040 (T031): the hash of the conduct text in force for the selected
  // season, sent with the registration so the server can prove the captain
  // accepted what the submit step showed.
  const [conductHash, setConductHash] = useState<string>("");
  const selectedSeason = seasons.find((s) => s.id === data.season_id);
  useEffect(() => {
    let live = true;
    expectedConductHash(selectedSeason?.code_of_conduct_md)
      .then((h) => {
        if (live) setConductHash(h);
      })
      .catch(() => {
        if (live) setConductHash("");
      });
    return () => {
      live = false;
    };
  }, [selectedSeason?.code_of_conduct_md]);



  const { data: rosterCandidates = [], isLoading: rosterCandidatesLoading } = useQuery<
    TeamRosterCandidate[]
  >({
    queryKey: ["club-roster-candidates", clubId],
    queryFn: async () => {
      const { data: members, error } = await supabase
        .from("club_members")
        .select("user_id, profiles:profiles(display_name, username)")
        .eq("club_id", clubId);
      if (error) throw new Error(error.message);
      return (members ?? []).map((member: any) => ({
        id: member.user_id as string,
        display_name: (member.profiles?.display_name ?? null) as string | null,
        username: (member.profiles?.username ?? null) as string | null,
      }));
    },
    enabled: !!clubId,
  });

  const steps = useMemo(() => {
    return createTeamWizardSteps({
      club: {
        id: clubId,
        name: club?.name ?? "Your Club",
        slug: club?.slug,
        logo_url: club?.logo_url,
        sport_name: club?.sport?.name,
        region: club?.region,
      },
      seasons,
      rosterCandidates,
      userTier: tier,
      currentUserId: uid ?? "",
      currentUserName: userName,
      t,
    });
  }, [clubId, club, seasons, rosterCandidates, tier, uid, userName, t]);

  if (membership.isError || !membership.isResolved || !membership.tier) {
    return (
      <div className="grid min-h-[50vh] place-items-center p-6 text-center">
        <p role="status" className="max-w-sm text-sm text-mist">
          {membership.isError ? t("membership.statusBeforeTeam") : t("membership.statusChecking")}
        </p>
      </div>
    );
  }

  // T129 / FR-118: Team is created THROUGH season registration
  async function submit() {
    if (submitting) return;
    if (!data.season_id) {
      toast.error("Please select a season for registration.");
      return;
    }
    if (!data.team_name || data.team_name.trim().length < 2) {
      toast.error("Please provide a valid team name.");
      return;
    }

    // FR-040 (T031): registration is refused unless the captain explicitly
    // accepted the code on the submit step and the hash is available.
    if (data.conduct_accepted !== true || !conductHash) {
      toast.error("Accept the current Code of Conduct before registering.");
      return;
    }

    setSubmitting(true);
    try {
      const season = seasons.find((s) => s.id === data.season_id);
      const isFree = (season?.entry_fee_cents ?? 0) === 0;

      const res: any = await registerSeason({
        data: {
          season_id: data.season_id,
          team_name: data.team_name.trim(),
          club_id: clubId,
          player_ids: data.player_ids ?? [],
          payment_method: isFree ? "free" : "hitpay",
          conduct_version_hash: conductHash,
        },
      });

      // Clear draft on successful creation
      await complete();
      toast.success("Team registered for season. Lead from the front.");
      setCompletion({
        id: res?.id || clubId,
        name: data.team_name.trim(),
      });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not create and register team.");
    } finally {
      setSubmitting(false);
    }
  }

  if (clubLoading || seasonsLoading || rosterCandidatesLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-5">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-glow" />
        <p className="mt-3 text-xs text-mist font-mono uppercase tracking-[0.2em]">
          Preparing Team Wizard...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+7.5rem)]">
      <CompletionScene
        open={!!completion}
        tone="mixed"
        eyebrow="Team Created & Registered"
        title={completion ? `${completion.name} enters the arena.` : ""}
        subtitle={`Official team established for ${club?.name ?? "your club"}.`}
        icon={Trophy}
        autoCloseMs={2000}
        onDone={() => navigate({ to: "/clubs/$clubId", params: { clubId } })}
      />
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/85 px-4 py-3 backdrop-blur">
        <BackButton fallbackTo={`/clubs/${clubId}`} />
        <p className="font-display text-base font-bold text-pearl">
          Create Team · {club?.name ?? "Club"}
        </p>
      </header>

      <div className="max-w-xl mx-auto p-5">
        <WizardShell
          steps={steps}
          step={step}
          data={data}
          update={update}
          onNext={next}
          onBack={back}
          onSubmit={submit}
          submitting={submitting}
          labels={{
            back: t("wizard.back"),
            next: t("wizard.continue"),
            submit: submitting ? t("wizard.registeringTeam") : t("wizard.registerTeam"),
            stepOf: t("wizard.stepOf"),
          }}
        />
      </div>
    </div>
  );
}
