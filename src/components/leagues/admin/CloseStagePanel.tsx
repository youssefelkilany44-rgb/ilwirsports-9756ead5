/**
 * Spec 024 US6 (T042, FR-033): the Close stage lists every blocker by name. It never offers a
 * close button: closing a season is an ILWIR action until a league-scoped close is wired.
 */
import { useI18n } from "@/lib/i18n";
import { closeBlockers } from "@/lib/leagues/season-close-blockers";
import type { SeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

export function CloseStagePanel({
  readiness,
  loading,
  error,
}: {
  readiness: SeasonCloseReadiness | null;
  loading: boolean;
  error: string | null;
}) {
  const { t } = useI18n();

  if (loading)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t("league.staff.loading")}
      </p>
    );
  if (error)
    return (
      <p role="alert" className="text-sm text-rose-200">
        {error}
      </p>
    );
  if (!readiness) return null;

  const blockers = closeBlockers(readiness);
  if (blockers.length === 0) {
    return <p className="text-sm text-emerald-200">{t("league.staff.close.ilwirOnly")}</p>;
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-foreground">{t("league.staff.close.refused")}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {blockers.map((b) => (
          <li key={b.key}>
            {t(`league.staff.blocker.${b.key}`).replace("{count}", String(b.count))}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t("league.staff.close.ilwirOnly")}</p>
    </div>
  );
}
