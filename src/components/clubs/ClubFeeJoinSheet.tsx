import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { listClubPlans, submitClubMembershipPayment } from "@/lib/club-fees.functions";
import { useI18n } from "@/lib/i18n";

function fmt(cents: number, currency: string) {
  return new Intl.NumberFormat("en-SG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export function ClubFeeJoinSheet({
  clubId,
  onClose,
  onSubmitted,
}: {
  clubId: string;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const { t } = useI18n();
  const listPlans = useServerFn(listClubPlans);
  const submit = useServerFn(submitClubMembershipPayment);
  const [planId, setPlanId] = useState<string | null>(null);
  const [method, setMethod] = useState<"duitnow_receipt" | "hitpay">("duitnow_receipt");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/i;
  const isValidClubId =
    typeof clubId === "string" && (UUID_RE.test(clubId) || SLUG_RE.test(clubId));

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["club-plans", clubId],
    queryFn: () => listPlans({ data: { clubId } }),
    enabled: isValidClubId,
  });

  const plans = data?.plans ?? [];
  const loadError = !isValidClubId ? "invalid_club_id" : (data as any)?.error;
  const selected = plans.find((p: any) => p.id === planId) ?? plans[0];

  async function handleSubmit() {
    if (!selected) return;
    // DuitNow is the manual-proof rail (client ref = receipt artifact).
    // HitPay needs no client ref: the server creates the provider payment
    // for the DB-resolved fee and returns its URL — a typed ID proves
    // nothing and is ignored server-side.
    if (method === "duitnow_receipt" && ref.trim().length < 2) {
      toast.error(t("clubs.fee.transferReferenceRequired"));
      return;
    }
    setBusy(true);
    try {
      const res = (await submit({
        data: {
          clubId,
          planId: selected.id,
          paymentMethod: method,
          paymentRef: method === "duitnow_receipt" ? ref.trim() : "hitpay",
        },
      })) as any;
      if (method === "hitpay" && res?.paymentUrl) {
        // Leave for the provider-hosted payment page; verification runs on
        // return (club page ?clubFee=<id> → verifyClubMembershipPayment).
        window.location.href = res.paymentUrl as string;
        return;
      }
      toast.success(t("clubs.fee.submitted"));
      onSubmitted();
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? t("clubs.fee.submitFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-md sm:items-center">
      <div className="relative w-full max-w-md rounded-t-3xl border border-border bg-card p-5 sm:rounded-3xl">
        <button
          onClick={onClose}
          aria-label={t("clubs.actions.close")}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full border border-border text-mist"
        >
          <X className="h-4 w-4" />
        </button>
        <h2 className="font-display text-lg font-bold text-pearl">{t("clubs.fee.joinTitle")}</h2>
        <p className="mt-1 text-[12px] text-mist">
          {t("clubs.fee.paymentNote")}
        </p>

        {isLoading || isFetching ? (
          <div className="grid place-items-center py-10 text-mist">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : loadError || plans.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
            <p>
              {loadError === "invalid_club_id"
                ? t("clubs.fee.invalidClubLink")
                : loadError === "club_not_found"
                  ? t("clubs.fee.clubNotFound")
                  : loadError
                    ? t("clubs.fee.loadPlansFailed")
                    : t("clubs.fee.noActivePlans")}
            </p>
            {loadError && loadError !== "invalid_club_id" && (
              <button
                onClick={() => refetch()}
                className="mt-3 rounded-full border border-border bg-background px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-pearl"
              >
                {t("common.tryAgain")}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-2">
              {plans.map((p: any) => {
                const active = (selected?.id ?? plans[0].id) === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => setPlanId(p.id)}
                    className={`flex w-full items-center justify-between rounded-2xl border p-3 text-left ${
                      active
                        ? "border-emerald-core bg-emerald-core/10"
                        : "border-border bg-background"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-pearl">{p.name}</p>
                      {p.description && (
                        <p className="mt-0.5 text-[11px] text-mist">{p.description}</p>
                      )}
                    </div>
                    <p className="font-display text-sm font-bold text-emerald-glow">
                      {fmt(p.fee_cents, p.currency)}{" "}
                      <span className="text-[10px] uppercase tracking-[0.18em] text-mist">
                        {p.period === "one_time"
                          ? t("clubs.fee.oneTime")
                          : p.period === "monthly"
                            ? t("clubs.fee.monthly")
                            : p.period === "yearly"
                              ? t("clubs.fee.yearly")
                              : ""}
                      </span>
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex gap-2">
              {(["duitnow_receipt", "hitpay"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMethod(m)}
                  className={`flex-1 rounded-full px-3 py-2 text-[11px] font-bold uppercase tracking-[0.18em] ${
                    method === m
                      ? "bg-pearl text-onyx"
                      : "border border-border bg-background text-mist"
                  }`}
                >
                  {m === "duitnow_receipt" ? t("clubs.fee.duitNowTransfer") : "HitPay"}
                </button>
              ))}
            </div>

            {/* DuitNow alone needs a client receipt ref; HitPay is
                provider-hosted (server creates the payment, no typed ID). */}
            {method === "duitnow_receipt" && (
              <>
                <label className="mt-3 block text-[10px] uppercase tracking-[0.22em] text-mist">
                  {t("clubs.fee.transferReferenceLabel")}
                </label>
                <input
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                  placeholder={t("clubs.fee.transferReferencePlaceholder")}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
                />
              </>
            )}
            {method === "hitpay" && (
              <p className="mt-3 rounded-xl border border-border bg-background px-3 py-2 text-[12px] text-mist">
                {t("clubs.fee.hitPayRedirectNote")}
              </p>
            )}

            <button
              onClick={handleSubmit}
              disabled={busy || !selected}
              className="mt-5 w-full rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft disabled:opacity-50"
            >
              {busy ? t("clubs.fee.submitting") : t("clubs.fee.submitForApproval")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
