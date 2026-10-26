/**
 * Spec 024 US6 (T040, FR-027, SC-009): League Admin shell. Seven stages in order, each with a
 * count, a status and, when read only, the reason. Loading, error and no-access states come first.
 */
import { useId, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import type { StaffStage } from "@/lib/leagues/staff-stages";
import { STAGE_ORDER, type StageReason } from "./stage-model";

export interface ShellStage {
  key: StaffStage;
  count: number | null;
  access: "editable" | "read_only";
  reason: StageReason | null;
}

export interface LeagueAdminShellProps {
  leagueName: string | null;
  hasAccess: boolean;
  stages: ShellStage[];
  loading: boolean;
  error: string | null;
  /** Optional detail per stage, rendered inside that stage's section. */
  details?: Partial<Record<StaffStage, ReactNode>>;
}

function StageSection({
  stage,
  details,
  t,
}: {
  stage: ShellStage;
  details?: ReactNode;
  t: (key: string) => string;
}) {
  const headingId = useId();
  const label = t(`league.staff.stage.${stage.key}`);
  const reasonKey =
    stage.reason === "no_grant_for_stage"
      ? "league.staff.reason.noGrant"
      : stage.reason === "wiring_pending"
        ? "league.staff.reason.wiringPending"
        : null;
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-2xl border border-border bg-card p-4"
      data-stage={stage.key}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold text-foreground">
          {label}
        </h2>
        <div className="flex items-center gap-2 text-xs">
          <span
            className="rounded-full border border-border px-2 py-1 font-mono text-foreground"
            aria-label="count"
          >
            {stage.count === null ? "—" : stage.count}
          </span>
          <span className="rounded-full bg-muted px-2 py-1 text-muted-foreground">
            {t(
              stage.access === "editable"
                ? "league.staff.status.editable"
                : "league.staff.status.readOnly",
            )}
          </span>
        </div>
      </div>
      {reasonKey && <p className="text-sm text-muted-foreground">{t(reasonKey)}</p>}
      {details}
    </section>
  );
}

export function LeagueAdminShell({
  leagueName,
  hasAccess,
  stages,
  loading,
  error,
  details,
}: LeagueAdminShellProps) {
  const { t } = useI18n();

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground"
      >
        {t("league.staff.loading")}
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-100"
      >
        <p>{t("league.staff.error")}</p>
        <p className="mt-1 text-xs">{error}</p>
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="space-y-2 rounded-2xl border border-border bg-card p-6">
        <h1 className="text-lg font-semibold text-foreground">{t("league.staff.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("league.staff.noAccess")}</p>
      </div>
    );
  }

  const byKey = new Map(stages.map((s) => [s.key, s]));
  const ordered = STAGE_ORDER.map((key) => byKey.get(key)).filter((s): s is ShellStage =>
    Boolean(s),
  );

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold text-foreground">
          {t("league.staff.title")}
          {leagueName ? `: ${leagueName}` : ""}
        </h1>
      </header>
      <ol className="space-y-3">
        {ordered.map((stage) => (
          <li key={stage.key}>
            <StageSection stage={stage} details={details?.[stage.key]} t={t} />
          </li>
        ))}
      </ol>
    </div>
  );
}
