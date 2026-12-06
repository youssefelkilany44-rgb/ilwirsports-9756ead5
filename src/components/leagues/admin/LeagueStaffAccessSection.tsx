/**
 * Spec 024 US6 (T043 tie-break, T044 grant UI, FR-024..FR-026, FR-037).
 * Mounted only inside the ILWIR admin league page. Each write goes through an M4 RPC, which
 * refuses non-admins and writes its own audit row. The client refusals here are a convenience.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";
import {
  grantLeagueStaff,
  listLeagueStaffGrants,
  revokeLeagueStaff,
  type StaffRpc,
} from "@/lib/leagues/staff-grants";
import type { StaffStage } from "@/lib/leagues/staff-stages";
import { TiebreakVersionControl, type TiebreakVersion } from "./TiebreakVersionControl";
import { LeagueStaffGrantsPanel } from "./LeagueStaffGrantsPanel";

const DEFAULT_TIEBREAK: TiebreakVersion = "v1-pts-gd-gs-h2h";

/** Bridges the typed rpc wrappers to the Supabase client. M1 columns and M4 RPCs are not in the generated types yet. */
const rpc: StaffRpc = (name, args) =>
  supabase.rpc(name as never, args as never) as unknown as PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;

export function LeagueStaffAccessSection({
  leagueId,
  seasonId,
}: {
  leagueId: string;
  seasonId: string | null;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();

  const seasonQuery = useQuery({
    queryKey: ["league-staff-access", "season-tiebreak", seasonId],
    enabled: Boolean(seasonId),
    queryFn: async (): Promise<string> => {
      // select("*") so the M1 column is read without widening the generated column list.
      const { data, error } = await supabase
        .from("league_seasons")
        .select("*")
        .eq("id", seasonId ?? "")
        .maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as unknown as { tiebreak_version?: string } | null;
      return row?.tiebreak_version ?? DEFAULT_TIEBREAK;
    },
  });

  const grantsQuery = useQuery({
    queryKey: ["league-staff-access", "grants", leagueId],
    queryFn: async () => {
      const result = await listLeagueStaffGrants(rpc, leagueId);
      if (!result.ok) throw new Error(result.error);
      return result.grants;
    },
  });

  const refresh = () => void qc.invalidateQueries({ queryKey: ["league-staff-access"] });
  const fail = (message: string) => toast.error(`${t("league.staff.failed")} ${message}`);

  const setTiebreak = useMutation({
    mutationFn: async (version: TiebreakVersion) => {
      const { error } = await rpc("set_league_tiebreak_version", {
        p_season_id: seasonId,
        p_version: version,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(t("league.staff.saved"));
      refresh();
    },
    onError: (e: Error) => fail(e.message),
  });

  const grant = useMutation({
    mutationFn: async (input: {
      userId: string;
      stages: StaffStage[];
      expiresAt: string | null;
    }) => {
      const result = await grantLeagueStaff(rpc, { leagueId, ...input });
      if (!result.ok) throw new Error(result.error);
    },
    onSuccess: () => {
      toast.success(t("league.staff.saved"));
      refresh();
    },
    onError: (e: Error) => fail(e.message),
  });

  const revoke = useMutation({
    mutationFn: async (input: { grantId: string; reason: string }) => {
      const result = await revokeLeagueStaff(rpc, input.grantId, input.reason);
      if (!result.ok) throw new Error(result.error);
    },
    onSuccess: () => {
      toast.success(t("league.staff.saved"));
      refresh();
    },
    onError: (e: Error) => fail(e.message),
  });

  return (
    <section
      data-testid="league-staff-access"
      className="space-y-5 rounded-2xl border border-emerald-500/15 bg-card p-5"
    >
      {seasonId ? (
        seasonQuery.isPending ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t("league.staff.loading")}
          </p>
        ) : seasonQuery.isError ? (
          <p role="alert" className="text-sm text-rose-200">
            {t("league.staff.error")}
          </p>
        ) : (
          <TiebreakVersionControl
            value={seasonQuery.data ?? DEFAULT_TIEBREAK}
            canEdit
            busy={setTiebreak.isPending}
            onSave={(version) => setTiebreak.mutate(version)}
          />
        )
      ) : null}

      {grantsQuery.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("league.staff.loading")}
        </p>
      ) : grantsQuery.isError ? (
        <p role="alert" className="text-sm text-rose-200">
          {t("league.staff.error")}
        </p>
      ) : (
        <LeagueStaffGrantsPanel
          leagueId={leagueId}
          grants={grantsQuery.data ?? []}
          busy={grant.isPending || revoke.isPending}
          onGrant={(input) => grant.mutate(input)}
          onRevoke={(input) => revoke.mutate(input)}
        />
      )}
    </section>
  );
}
