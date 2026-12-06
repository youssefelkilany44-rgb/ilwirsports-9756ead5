/**
 * Spec 024 US6 (T044, FR-024, FR-025, FR-026): ILWIR admin grant UI. Seven stage checkboxes,
 * no admin option, optional expiry, revoke with a reason of at least 8 characters.
 */
import { useId, useState, type FormEvent } from "react";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";
import { STAFF_STAGE_KEYS, type StaffStage } from "@/lib/leagues/staff-stages";
import { GRANT_REASON_MIN_LENGTH } from "@/lib/leagues/staff-grants";

export interface PanelGrant {
  id: string;
  user_id: string;
  stages: string[];
  expires_at: string | null;
  revoked_at: string | null;
}

export interface LeagueStaffGrantsPanelProps {
  leagueId: string;
  grants: PanelGrant[];
  busy: boolean;
  onGrant: (input: { userId: string; stages: StaffStage[]; expiresAt: string | null }) => void;
  onRevoke: (input: { grantId: string; reason: string }) => void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ActiveGrantRow({
  grant,
  busy,
  onRevoke,
  stageLabel,
}: {
  grant: PanelGrant;
  busy: boolean;
  onRevoke: LeagueStaffGrantsPanelProps["onRevoke"];
  stageLabel: (s: string) => string;
}) {
  const { t } = useI18n();
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const canRevoke = !busy && reason.trim().length >= GRANT_REASON_MIN_LENGTH;
  const stageNames = grant.stages.map(stageLabel).join(", ");

  return (
    <li className="space-y-2 rounded-xl border border-border p-3">
      <p className="text-sm font-medium text-foreground">{grant.user_id}</p>
      <p className="text-xs text-muted-foreground">
        {t("league.staff.grants.stagesList", { stages: stageNames })}
      </p>
      <label htmlFor={reasonId} className="block text-xs font-medium text-muted-foreground">
        {t("league.staff.grants.revokeReason")}
      </label>
      <input
        id={reasonId}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        aria-describedby={`${reasonId}-help`}
        className="min-h-[44px] w-full rounded-md border border-border bg-card px-3 text-sm text-foreground"
      />
      <p id={`${reasonId}-help`} className="text-xs text-muted-foreground">
        {t("league.staff.grants.reasonHelp")}
      </p>
      <button
        type="button"
        disabled={!canRevoke}
        onClick={() => onRevoke({ grantId: grant.id, reason: reason.trim() })}
        className="min-h-[44px] rounded-md border border-rose-500/40 px-4 text-sm font-semibold text-rose-200 disabled:opacity-50"
      >
        {t("league.staff.grants.revoke")}
      </button>
    </li>
  );
}

export function LeagueStaffGrantsPanel({
  leagueId,
  grants,
  busy,
  onGrant,
  onRevoke,
}: LeagueStaffGrantsPanelProps) {
  const { t } = useI18n();
  const userIdId = useId();
  const expiresId = useId();
  const [userId, setUserId] = useState("");
  const [picked, setPicked] = useState<Set<StaffStage>>(new Set());
  const [expiresLocal, setExpiresLocal] = useState("");

  const trimmedUser = userId.trim();
  const validUser = UUID_RE.test(trimmedUser);
  const stages = STAFF_STAGE_KEYS.filter((s) => picked.has(s));
  const canGrant = !busy && validUser && stages.length > 0;
  const stageLabel = (s: string) => t(`league.staff.stage.${s}`);

  const toggle = (stage: StaffStage) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(stage)) next.delete(stage);
      else next.add(stage);
      return next;
    });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canGrant) return;
    onGrant({
      userId: trimmedUser,
      stages,
      expiresAt: expiresLocal ? new Date(expiresLocal).toISOString() : null,
    });
  };

  const active = grants.filter((g) => g.revoked_at === null);

  return (
    <section
      aria-labelledby={`${leagueId}-grants-title`}
      className="space-y-4 rounded-2xl border border-border bg-card p-4"
    >
      <h3 id={`${leagueId}-grants-title`} className="text-sm font-semibold text-foreground">
        {t("league.staff.grants.title")}
      </h3>
      <p className="text-xs text-muted-foreground">{t("league.staff.grants.adminNote")}</p>

      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1">
          <label htmlFor={userIdId} className="block text-xs font-medium text-muted-foreground">
            {t("league.staff.grants.userId")}
          </label>
          <input
            id={userIdId}
            value={userId}
            onChange={(event) => setUserId(event.target.value)}
            aria-describedby={`${userIdId}-help`}
            autoComplete="off"
            className="min-h-[44px] w-full rounded-md border border-border bg-card px-3 font-mono text-sm text-foreground"
          />
          <p id={`${userIdId}-help`} className="text-xs text-muted-foreground">
            {userId && !validUser
              ? t("league.staff.grants.invalidUser")
              : t("league.staff.grants.userIdHelp")}
          </p>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-muted-foreground">
            {t("league.staff.grants.stages")}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {STAFF_STAGE_KEYS.map((stage) => (
              <label
                key={stage}
                className="flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 text-sm text-foreground"
              >
                <input
                  type="checkbox"
                  data-stage={stage}
                  checked={picked.has(stage)}
                  onChange={() => toggle(stage)}
                  className="h-5 w-5"
                />
                {stageLabel(stage)}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1">
          <label htmlFor={expiresId} className="block text-xs font-medium text-muted-foreground">
            {t("league.staff.grants.expires")}
          </label>
          <input
            id={expiresId}
            type="datetime-local"
            value={expiresLocal}
            onChange={(event) => setExpiresLocal(event.target.value)}
            className="min-h-[44px] w-full max-w-xs rounded-md border border-border bg-card px-3 text-sm text-foreground"
          />
        </div>

        <button
          type="submit"
          disabled={!canGrant}
          className="min-h-[44px] rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          {t("league.staff.grants.grant")}
        </button>
      </form>

      {active.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("league.staff.grants.none")}</p>
      ) : (
        <ul className="space-y-3">
          {active.map((grant) => (
            <ActiveGrantRow
              key={grant.id}
              grant={grant}
              busy={busy}
              onRevoke={onRevoke}
              stageLabel={stageLabel}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
