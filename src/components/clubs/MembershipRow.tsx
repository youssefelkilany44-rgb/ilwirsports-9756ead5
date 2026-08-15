/**
 * Presentational row for a paid club membership in the Club console Members tab.
 * Extracted from src/routes/clubs_.$clubId.manage.tsx so render-level tests can
 * assert pill / actions transitions without booting the full route + auth stack.
 */
import { Check, X } from "lucide-react";
import { membershipPillState } from "@/lib/club-console-helpers";
import { useI18n } from "@/lib/i18n";

export type MembershipRowData = {
  id: string;
  status: string;
  payment_method?: string | null;
  payment_ref?: string | null;
  expires_at?: string | null;
  profile?: { display_name?: string | null } | null;
  plan?: { name?: string | null; fee_cents?: number; currency?: string } | null;
};

function fmt(cents?: number, currency?: string) {
  if (cents == null || !currency) return "";
  return new Intl.NumberFormat("en-MY", { style: "currency", currency }).format(cents / 100);
}

export function MembershipRow({
  m,
  onApprove,
  onReject,
}: {
  m: MembershipRowData;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
}) {
  const { t } = useI18n();
  const pill = membershipPillState(m.status);
  return (
    <li
      data-testid={`membership-row-${m.id}`}
      className="rounded-2xl border border-border bg-card p-3"
    >
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-core/20 text-[12px] font-bold text-emerald-glow">
          {m.profile?.display_name?.[0]?.toUpperCase() ?? "?"}
        </div>
        <div className="flex-1">
          <p className="text-sm text-pearl">{m.profile?.display_name ?? t("clubs.members.player")}</p>
          <p className="text-[11px] text-mist">
            {m.plan?.name ?? "—"} · {m.plan ? fmt(m.plan.fee_cents, m.plan.currency) : ""}
          </p>
          {m.payment_ref && (
            <p className="text-[10px] uppercase tracking-[0.18em] text-mist">
              {m.payment_method === "duitnow_receipt" ? t("clubs.fee.duitNow") : "HitPay"} · {t("clubs.members.reference")} {" "}
              <span className="text-pearl">{m.payment_ref}</span>
            </p>
          )}
        </div>
        {pill.kind === "actions" ? (
          <div className="flex gap-1" data-testid={`membership-actions-${m.id}`}>
            <button
              onClick={() => onApprove(m.id)}
              aria-label={t("clubs.members.approve")}
              className="grid h-9 w-9 place-items-center rounded-full bg-emerald-core text-onyx"
            >
              <Check className="h-4 w-4" />
            </button>
            <button
              onClick={() => onReject(m.id)}
              aria-label={t("clubs.members.reject")}
              className="grid h-9 w-9 place-items-center rounded-full border border-border text-mist"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <span
            data-testid={`membership-pill-${m.id}`}
            className="rounded-full bg-mist/15 px-2 py-1 text-[9px] uppercase tracking-[0.22em] text-mist"
          >
            {t(`clubs.members.status.${m.status}`)}
          </span>
        )}
      </div>
      {m.expires_at && (
        <p className="mt-2 text-[10px] uppercase tracking-[0.22em] text-mist">
          {t("clubs.members.expires", { date: new Date(m.expires_at).toLocaleDateString() })}
        </p>
      )}
    </li>
  );
}
