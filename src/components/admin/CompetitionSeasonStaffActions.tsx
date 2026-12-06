import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";
import {
  staffCompetitionPlayerAction,
  staffListCompetitionSeasonTargets,
} from "@/lib/admin-league-lifecycle.functions";

const ACTIONS = [
  { value: "message_player", labelKey: "league.admin.playerActions.messagePlayer" },
  { value: "message_season", labelKey: "league.admin.playerActions.messageSeason" },
  { value: "report_player", labelKey: "league.admin.playerActions.reportPlayer" },
  { value: "remove_player", labelKey: "league.admin.playerActions.removePlayer" },
  { value: "remove_team", labelKey: "league.admin.playerActions.removeTeam" },
] as const;
type Action = (typeof ACTIONS)[number]["value"];
type ActionInput = {
  action: Action;
  season_id: string;
  target_user_id?: string;
  team_id?: string;
  message?: string;
  reason: string;
  refund_owed?: boolean;
};
type Targets = {
  players: Array<{ userId: string; displayName: string }>;
  flexPlayers: Array<{ entryId: string; userId: string; displayName: string }>;
  teams: Array<{ teamId: string; name: string }>;
};
type PreviewState = { input: ActionInput; token: string; payload: Record<string, any> };

export function CompetitionSeasonStaffActions({
  seasonId,
  targetUserId: profileTargetUserId,
  profileFlexEligible = false,
}: {
  seasonId: string;
  targetUserId?: string;
  profileFlexEligible?: boolean;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const loadTargets = useServerFn(staffListCompetitionSeasonTargets);
  const runAction = useServerFn(staffCompetitionPlayerAction);
  const targets = useQuery<Targets>({
    queryKey: ["competition-season-action-targets", seasonId],
    queryFn: () => loadTargets({ data: { seasonId } }),
  });
  const [action, setAction] = useState<Action>("message_player");
  const [targetUserId, setTargetUserId] = useState(profileTargetUserId ?? "");
  const [teamId, setTeamId] = useState("");
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [refundQuestion, setRefundQuestion] = useState(false);
  const [refundOwed, setRefundOwed] = useState<boolean | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [feedback, setFeedback] = useState<"success" | "error" | null>(null);
  const [serverError, setServerError] = useState("");

  const clearReview = () => {
    setPreview(null);
    setRefundQuestion(false);
    setRefundOwed(null);
    setFeedback(null);
    setServerError("");
  };

  const mutation = useMutation({
    mutationFn: (request: { input: ActionInput; confirmToken?: string }) => runAction({
      data: {
        ...request.input,
        ...(request.confirmToken ? { confirm_token: request.confirmToken } : {}),
      },
    }),
    onSuccess: (raw, request) => {
      const result = raw as any;
      const response = result?.structuredContent ?? result;
      const payload = response?.competition_staff_preview
        ?? response?.competition_staff_result
        ?? response;
      if (result?.isError || response?.error) {
        setPreview(null);
        setFeedback("error");
        setServerError(String(response?.error?.message ?? ""));
        return;
      }
      if (payload?.question && payload?.no_change) {
        setRefundQuestion(true);
        setRefundOwed(null);
        setFeedback(null);
        return;
      }
      if (typeof payload?.confirm_token === "string") {
        setPreview({ input: request.input, token: payload.confirm_token, payload });
        setFeedback(null);
        return;
      }
      setPreview(null);
      setRefundQuestion(false);
      setFeedback("success");
      setServerError("");
      setTargetUserId(profileTargetUserId ?? "");
      setTeamId("");
      setMessage("");
      setReason("");
      setRefundOwed(null);
      void targets.refetch();
      void queryClient.invalidateQueries({ queryKey: ["season-player-issues", seasonId] });
    },
    onError: () => {
      setPreview(null);
      setFeedback("error");
      setServerError("");
    },
  });

  const labelForPlayer = (userId: string) => {
    const player = targets.data?.players.find((row) => row.userId === userId);
    return player?.displayName || userId.slice(0, 8);
  };
  const inputForCurrentForm = (): ActionInput => ({
    action,
    season_id: seasonId,
    ...(action === "message_player" || action === "report_player" || action === "remove_player"
      ? { target_user_id: targetUserId }
      : {}),
    ...(action === "remove_team" ? { team_id: teamId } : {}),
    ...(action === "message_player" || action === "message_season" ? { message: message.trim() } : {}),
    reason: reason.trim(),
    ...(refundOwed !== null && (action === "remove_player" || action === "remove_team")
      ? { refund_owed: refundOwed }
      : {}),
  });
  const targetRequired = action === "message_player" || action === "report_player" || action === "remove_player";
  const needsTeam = action === "remove_team";
  const needsMessage = action === "message_player" || action === "message_season";
  const profileTargetIsCurrentPlayer = !profileTargetUserId || !targets.isSuccess ||
    targets.data.players.some((row) => row.userId === profileTargetUserId);
  const profileTargetIsFlexPlayer = !!profileTargetUserId && profileFlexEligible &&
    !!targets.data?.flexPlayers.some((row) => row.userId === profileTargetUserId);
  const profileTargetIsStale = !!profileTargetUserId && targets.isSuccess && !profileTargetIsCurrentPlayer;
  const visibleActions = ACTIONS.filter((item) =>
    !profileTargetUserId || item.value === "message_player" || item.value === "report_player" ||
      (item.value === "remove_player" && profileTargetIsFlexPlayer),
  );
  const validTarget = !targetRequired || targetUserId.length > 0;
  const validTeam = !needsTeam || teamId.length > 0;
  const validMessage = !needsMessage || message.trim().length >= 2;
  const validReason = reason.trim().length >= 8;
  const refundAnswered = !refundQuestion || refundOwed !== null;
  const canPreview = validTarget && validTeam && validMessage && validReason && refundAnswered &&
    profileTargetIsCurrentPlayer && !mutation.isPending;

  const beginPreview = () => {
    setFeedback(null);
    mutation.mutate({ input: inputForCurrentForm() });
  };

  const confirmPreview = () => {
    if (!preview) return;
    mutation.mutate({ input: preview.input, confirmToken: preview.token });
  };

  const currentActionLabel = ACTIONS.find((item) => item.value === (preview?.input.action ?? action));
  const restricted = targets.isError && /forbidden|staff access/i.test(String(targets.error?.message ?? ""));

  return (
    <section
      data-testid="competition-season-staff-actions"
      className="space-y-4 rounded-2xl border border-emerald-500/15 bg-card p-4"
    >
      <header>
        <h2 className="font-display text-lg font-bold text-foreground">{t("league.admin.playerActions.title")}</h2>
      </header>

      {targets.isLoading && <p role="status" className="text-sm text-muted-foreground">{t("league.admin.playerActions.loading")}</p>}
      {targets.isError && (
        <div role="alert" className="space-y-2 text-sm text-rose-200">
          <p>{restricted ? t("league.admin.playerActions.restricted") : t("league.admin.playerActions.loadFailed")}</p>
          <button type="button" onClick={() => void targets.refetch()} className="min-h-[44px] underline">
            {t("league.admin.playerActions.retry")}
          </button>
        </div>
      )}
      {targets.isSuccess && targets.data.players.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">{t("league.admin.playerActions.noPlayers")}</p>
      )}

      {targets.isSuccess && targets.data.players.length > 0 && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">{t("league.admin.playerActions.action")}</span>
            <select
              value={action}
              onChange={(event) => { setAction(event.target.value as Action); setTargetUserId(profileTargetUserId ?? ""); setTeamId(""); clearReview(); }}
              disabled={mutation.isPending || !!preview}
              className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
            >
              {visibleActions.map((item) => <option key={item.value} value={item.value}>{t(item.labelKey)}</option>)}
            </select>
          </label>

          {targetRequired && (
            <div className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">{t("league.admin.playerActions.player")}</span>
              {profileTargetUserId ? (
                <p className="min-h-[44px] rounded-md border border-border bg-background px-3 py-3 text-sm text-foreground">
                  {labelForPlayer(profileTargetUserId)}
                </p>
              ) : (
                <select
                  value={targetUserId}
                  onChange={(event) => { setTargetUserId(event.target.value); clearReview(); }}
                  disabled={mutation.isPending || !!preview}
                  className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                >
                  <option value="">{t("league.admin.playerActions.choosePlayer")}</option>
                  {(action === "remove_player" ? targets.data.flexPlayers : targets.data.players).map((row) => (
                    <option key={row.userId} value={row.userId}>
                      {row.displayName || row.userId.slice(0, 8)}
                    </option>
                  ))}
                </select>
              )}
              {action === "remove_player" && targets.data.flexPlayers.length === 0 && (
                <span className="mt-1 block text-xs text-muted-foreground">{t("league.admin.playerActions.noFlexPlayers")}</span>
              )}
            </div>
          )}

          {profileTargetIsStale && (
            <p role="status" className="text-sm text-muted-foreground">
              {t("league.admin.playerActions.profileTargetStale")}
            </p>
          )}

          {needsTeam && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">{t("league.admin.playerActions.team")}</span>
              <select
                value={teamId}
                onChange={(event) => { setTeamId(event.target.value); clearReview(); }}
                disabled={mutation.isPending || !!preview}
                className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="">{t("league.admin.playerActions.chooseTeam")}</option>
                {targets.data.teams.map((team) => (
                  <option key={team.teamId} value={team.teamId}>{team.name || team.teamId.slice(0, 8)}</option>
                ))}
              </select>
              {targets.data.teams.length === 0 && (
                <span className="mt-1 block text-xs text-muted-foreground">{t("league.admin.playerActions.noTeams")}</span>
              )}
            </label>
          )}

          {needsMessage && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">{t("league.admin.playerActions.message")}</span>
              <textarea
                value={message}
                onChange={(event) => { setMessage(event.target.value); clearReview(); }}
                minLength={2}
                maxLength={500}
                disabled={mutation.isPending || !!preview}
                className="min-h-24 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </label>
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">{t("league.admin.playerActions.reason")}</span>
            <textarea
              value={reason}
              onChange={(event) => { setReason(event.target.value); clearReview(); }}
              minLength={8}
              maxLength={500}
              disabled={mutation.isPending || !!preview}
              className="min-h-20 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>

          {refundQuestion && (
            <fieldset className="space-y-2 rounded-md border border-amber-400/30 p-3">
              <legend className="px-1 text-sm font-semibold text-amber-100">{t("league.admin.playerActions.refundQuestion")}</legend>
              <label className="flex min-h-[44px] items-center gap-2 text-sm text-foreground">
                <input type="radio" name={`refund-owed-${seasonId}`} checked={refundOwed === true} onChange={() => setRefundOwed(true)} />
                {t("league.admin.playerActions.yes")}
              </label>
              <label className="flex min-h-[44px] items-center gap-2 text-sm text-foreground">
                <input type="radio" name={`refund-owed-${seasonId}`} checked={refundOwed === false} onChange={() => setRefundOwed(false)} />
                {t("league.admin.playerActions.no")}
              </label>
              <p className="text-xs text-muted-foreground">{t("league.admin.playerActions.noMoneyMoved")}</p>
            </fieldset>
          )}

          {feedback === "error" && <p role="alert" className="text-sm text-rose-200">{serverError || t("league.admin.playerActions.actionFailed")}</p>}
          {feedback === "success" && <p role="status" className="text-sm text-emerald-200">{t("league.admin.playerActions.actionComplete")}</p>}

          {preview ? (
            <div className="space-y-3 rounded-xl border border-amber-400/30 bg-amber-500/5 p-3" role="group" aria-label={t("league.admin.playerActions.previewTitle")}>
              <h3 className="text-sm font-semibold text-foreground">{t("league.admin.playerActions.previewTitle")}</h3>
              <p className="text-sm text-foreground">{currentActionLabel ? t(currentActionLabel.labelKey) : ""}</p>
              {preview.payload.target_user_id && <p className="text-sm text-muted-foreground">{labelForPlayer(String(preview.payload.target_user_id))}</p>}
              {preview.payload.team_name && <p className="text-sm text-muted-foreground">{String(preview.payload.team_name)}</p>}
              {typeof preview.payload.recipients === "number" && (
                <p className="text-sm text-muted-foreground">{t("league.admin.playerActions.recipients")}: {preview.payload.recipients}</p>
              )}
              {preview.payload.message && <p className="whitespace-pre-wrap text-sm text-foreground">{String(preview.payload.message)}</p>}
              {preview.payload.reason && <p className="text-sm text-muted-foreground">{t("league.admin.playerActions.reason")}: {String(preview.payload.reason)}</p>}
              {preview.payload.refund && (
                <p className="text-sm text-amber-100">
                  {t("league.admin.playerActions.refundQuestion")} {preview.payload.refund.owed ? t("league.admin.playerActions.yes") : t("league.admin.playerActions.no")} · {t("league.admin.playerActions.noMoneyMoved")}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={confirmPreview} disabled={mutation.isPending} className="min-h-[44px] rounded-md bg-emerald-500 px-4 text-sm font-semibold text-emerald-950 disabled:opacity-50">
                  {mutation.isPending ? t("league.admin.playerActions.working") : t("league.admin.playerActions.confirm")}
                </button>
                <button type="button" onClick={clearReview} disabled={mutation.isPending} className="min-h-[44px] rounded-md border border-border px-4 text-sm text-foreground disabled:opacity-50">
                  {t("league.admin.playerActions.edit")}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={beginPreview}
              disabled={!canPreview || targets.isLoading || targets.isError}
              className="min-h-[44px] rounded-md bg-emerald-500 px-4 text-sm font-semibold text-emerald-950 disabled:opacity-50"
            >
              {mutation.isPending ? t("league.admin.playerActions.working") : t("league.admin.playerActions.preview")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
