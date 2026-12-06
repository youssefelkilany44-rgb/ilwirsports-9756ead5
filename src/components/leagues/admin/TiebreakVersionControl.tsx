/**
 * Spec 024 US6 (T043, FR-037): tie-break version per season. ILWIR admins only.
 * Staff (canEdit false) see the current version as text and no control.
 */
import { useEffect, useId, useState, type FormEvent } from "react";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";

export const TIEBREAK_VERSIONS = ["v1-pts-gd-gs-h2h", "v2-pts-gd-gs-h2h-fairplay"] as const;
export type TiebreakVersion = (typeof TIEBREAK_VERSIONS)[number];

const LABEL_KEY: Record<TiebreakVersion, string> = {
  "v1-pts-gd-gs-h2h": "league.staff.tiebreak.v1",
  "v2-pts-gd-gs-h2h-fairplay": "league.staff.tiebreak.v2",
};

export interface TiebreakVersionControlProps {
  value: string;
  canEdit: boolean;
  busy: boolean;
  onSave: (version: TiebreakVersion) => void;
}

export function TiebreakVersionControl({
  value,
  canEdit,
  busy,
  onSave,
}: TiebreakVersionControlProps) {
  const { t } = useI18n();
  const selectId = useId();
  const [draft, setDraft] = useState<string>(value);

  useEffect(() => setDraft(value), [value]);

  if (!canEdit) {
    return (
      <div className="space-y-1">
        <p className="text-xs font-semibold text-muted-foreground">
          {t("league.staff.tiebreak.title")}
        </p>
        <p className="text-sm text-foreground">
          {t("league.staff.tiebreak.current", { version: value })}
        </p>
        <p className="text-xs text-muted-foreground">{t("league.staff.tiebreak.ilwirOnly")}</p>
      </div>
    );
  }

  const isVersion = (v: string): v is TiebreakVersion =>
    (TIEBREAK_VERSIONS as readonly string[]).includes(v);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isVersion(draft) && draft !== value) onSave(draft);
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor={selectId} className="block text-xs font-medium text-muted-foreground">
        {t("league.staff.tiebreak.title")}
      </label>
      <select
        id={selectId}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        className="min-h-[44px] w-full max-w-sm rounded-md border border-border bg-card px-3 text-sm text-foreground"
      >
        {TIEBREAK_VERSIONS.map((version) => (
          <option key={version} value={version}>
            {t(LABEL_KEY[version])}
          </option>
        ))}
      </select>
      <button
        type="submit"
        disabled={busy || draft === value}
        className="min-h-[44px] rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        {t("league.staff.tiebreak.save")}
      </button>
    </form>
  );
}
