/**
 * MEM-8 — /membership/billing
 * Lists this user's billing history (intents log) + auto-renew toggle.
 * Active tier comes from useMembership(); detail (period_end, cancel_at_period_end)
 * from getMyMembershipDetail.
 */
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BackButton } from "@/components/navigation/BackButton";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Receipt } from "lucide-react";
import {
  getMyBillingHistory,
  getMyMembershipDetail,
  getMyMembershipGift,
} from "@/lib/membership-admin.functions";
import { cancelMyMembershipAtPeriodEnd } from "@/lib/membership-lifecycle-runtime.functions";
import { closeMembershipCheckoutIntent } from "@/lib/membership-billing.functions";
import { TIER_LABEL, type MembershipTier } from "@/lib/membership-perks";
import { useMembership } from "@/hooks/use-membership";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";

export const Route = createFileRoute("/membership/billing")({
  head: () => ({
    meta: [
      { title: "Billing — ILWIR Membership" },
      {
        name: "description",
        content: "Your membership receipts, renewal status, and auto-renew controls.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BillingPage,
});

function money(c: number, ccy = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: ccy }).format(
    (c ?? 0) / 100,
  );
}
function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-MY", { dateStyle: "medium", timeStyle: "short" });
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    completed: "bg-emerald-500/15 text-emerald-200",
    pending: "bg-amber-500/15 text-amber-100",
    failed: "bg-rose-500/15 text-rose-200",
    cancelled: "bg-white/10 text-mist",
  };
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${map[status] ?? "bg-white/10 text-mist"}`}
    >
      {status}
    </span>
  );
}

function BillingPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const membership = useMembership();
  const histFn = useServerFn(getMyBillingHistory);
  const detailFn = useServerFn(getMyMembershipDetail);
  const cancelFn = useServerFn(cancelMyMembershipAtPeriodEnd);

  // PHD5-007: a signed-out visitor used to fire both billing server fns, which
  // reject for guests and surfaced as the route error boundary ("Something went
  // wrong"). Gate exactly like /orders: a lapsed session or a confirmed
  // signed-out visitor gets the sign-in state and no billing query runs.
  const authLapsed = useIsAuthLapsed();
  const { user, authConfirmed } = useAuth();
  const signedOut = authConfirmed && !user;
  const restricted = authLapsed || signedOut;
  const canQuery = !restricted && authConfirmed && !!user;

  const hist = useQuery({
    queryKey: ["my-billing"],
    queryFn: () => histFn(),
    enabled: canQuery,
  });
  const detail = useQuery({
    queryKey: ["my-membership-detail-billing"],
    queryFn: () => detailFn(),
    enabled: canQuery,
  });

  // R191: a gift needs its giver and kind, and must never read as a renewal.
  const giftFn = useServerFn(getMyMembershipGift);
  const gift = useQuery({
    queryKey: ["my-membership-gift"],
    queryFn: () => giftFn(),
    enabled: canQuery,
    staleTime: 60_000,
  });

  // Same failure as the close button: a native confirm() that a browser can
  // suppress leaves the member clicking a button that appears to do nothing.
  // Turning off a renewal is the worst place to be unsure whether it worked, so
  // the confirmation happens in the page and the refusal carries a retry.
  const [confirmCancelAutoRenew, setConfirmCancelAutoRenew] = useState(false);
  const cancel = useMutation({
    mutationFn: (tier: "plus" | "pro" | "elite") => cancelFn({ data: { tier } }),
    onSuccess: () => {
      setConfirmCancelAutoRenew(false);
      toast.success("Auto-renew turned off — perks remain until period end.");
      qc.invalidateQueries({ queryKey: ["my-membership-detail-billing"] });
      qc.invalidateQueries({ queryKey: ["my-membership-detail"] });
    },
    onError: (e: any, variables: "plus" | "pro" | "elite") => {
      const providerRefused = String(e?.message ?? "").includes("provider_cancel_failed");
      toast.error(
        providerRefused
          ? "We could not confirm cancellation with the payment provider. Check billing or contact support before starting another subscription."
          : e?.message ?? "Could not cancel",
        providerRefused && variables
          ? { action: { label: "Try again", onClick: () => cancel.mutate(variables) } }
          : undefined,
      );
    },
  });

  // 2026-12-15: a pending row had no way out. A member who walked away from a
  // checkout could only finish it or ask support, while the row kept standing in
  // front of the next purchase. Closing it does not delete it: the row stays on
  // this screen as abandoned, which is what the screen already does with the
  // other attempts that did not finish.
  //
  // The server asks the payment provider before it writes anything, so the answer
  // can be a refusal. The refusals do not all mean the same thing, and they are
  // not rendered the same way: "still open at the provider" is information the
  // member needs, while "the provider did not answer" is a failure of ours.
  const closeFn = useServerFn(closeMembershipCheckoutIntent);
  const [closeNotice, setCloseNotice] = useState<
    { tone: "info" | "error"; text: string; action?: { label: string; onClick: () => void } } | null
  >(null);
  // R196: the close action is confirmed in the page, not in a native confirm().
  // A dialog the browser can suppress or the member can dismiss without reading
  // made a refusal look like a dead button - the member clicked Close, nothing
  // happened, and the reason never reached them.
  const [pendingCloseId, setPendingCloseId] = useState<string | null>(null);
  const closeIntent = useMutation({
    mutationFn: (intentId: string) => closeFn({ data: { intent_id: intentId } }),
    onSuccess: (res: { ok: boolean; reason?: string }, intentId: string) => {
      setPendingCloseId(null);
      if (res?.ok) {
        setCloseNotice({
          tone: "info",
          text: "Checkout closed. The row stays here as abandoned, and nothing was charged.",
        });
        qc.invalidateQueries({ queryKey: ["my-billing"] });
        return;
      }
      if (res?.reason === "checkout_live_at_provider") {
        // No provider link: my_billing_history does not return a checkout_url, and
        // a button that goes nowhere is worse than words. The way out is to finish
        // or abandon that checkout at HitPay, then re-check from here.
        setCloseNotice({
          tone: "info",
          text: "This checkout is still open at HitPay. Finish it there, or abandon it there - starting a new one is blocked until it is gone. Nothing has changed here and you have not been charged by us.",
          action: { label: "Check again", onClick: () => closeIntent.mutate(intentId) },
        });
        return;
      }
      if (res?.reason === "provider_state_unreadable") {
        setCloseNotice({
          tone: "error",
          text: "We could not reach your payment provider, so nothing was changed. Try again in a minute.",
          action: { label: "Try again", onClick: () => closeIntent.mutate(intentId) },
        });
        return;
      }
      setCloseNotice({ tone: "info", text: "This row is already closed." });
      qc.invalidateQueries({ queryKey: ["my-billing"] });
    },
    onError: (e: any) =>
      setCloseNotice({
        tone: "error",
        text: e?.message ?? "We could not close this checkout. Nothing was changed.",
      }),
  });

  const m = detail.data as any;
  const tier = membership.tier;

  if (restricted) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">
        <header className="sticky top-0 z-20 -mx-4 flex items-center gap-3 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md md:-mx-6 md:px-6">
          <BackButton fallbackTo="/membership" label="Memberships" />
          <h1 className="font-display text-base font-bold text-pearl">Billing</h1>
        </header>
        <div data-testid="billing-restricted">
          {authLapsed ? (
            <AuthLapseEmpty />
          ) : (
            <AuthLapseEmpty description="Sign in to see your membership receipts and renewal settings." />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">
      <header className="sticky top-0 z-20 -mx-4 flex items-center gap-3 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md md:-mx-6 md:px-6">
        <BackButton fallbackTo="/membership" label="Memberships" />
        <p className="font-display text-base font-bold text-pearl">Billing</p>
      </header>

      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Billing</h1>
          <p className="text-sm text-mist">Receipts, renewals, and auto-renew controls.</p>
        </div>
        <Link
          to={"/membership" as never}
          className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-gold hover:bg-gold/20"
        >
          Plans
        </Link>
      </header>

      {/* Status card */}
      <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
          {t("membership.planCurrent")}
        </div>
        {membership.isError ? (
          <p role="status" className="mt-2 text-sm text-mist">
            {t("membership.statusUnavailableRetry")}
          </p>
        ) : !membership.isResolved || detail.isLoading ? (
          <p role="status" className="mt-2 text-sm text-mist">
            {t("membership.statusChecking")}
          </p>
        ) : tier ? (
          <>
            <div className="mt-1 flex flex-wrap items-baseline gap-2">
              <span className="font-display text-2xl font-bold">{TIER_LABEL[tier]}</span>
              {m?.status ? <StatusPill status={m.status} /> : null}
            </div>
            {membership.tierSource === "provider" ? (
              <p className="mt-1 text-xs text-mist" data-testid="billing-provider-source">
                Active with your payment provider. Receipts below can lag behind a charge by a few
                minutes.
              </p>
            ) : null}
            {m?.provider === "gift" ? (
              <>
                <p className="mt-2 text-sm text-mist">
                  {gift.data?.kind === "trial"
                    ? t("membership.freeTrial")
                    : t("membership.giftFrom", {
                        gifter: gift.data?.gifter_display ?? t("membership.giftTeam"),
                      })}
                </p>
                {m?.period_end ? (
                  <p className="mt-1 text-sm text-mist">
                    {t("membership.endsOn", { date: fmtDate(m.period_end) })}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-mist">{t("membership.giftNoCharge")}</p>
              </>
            ) : m?.period_end ? (
              <p className="mt-2 text-sm text-mist">
                {membership.isTrial ? (
                  // A granted trial is not a renewal: it ends, and nothing is
                  // charged. Saying "Renews on" would tell a member to expect a
                  // charge that never comes.
                  <span data-testid="billing-trial-ends">
                    {t("membership.trialEndsOn", { date: fmtDate(m.period_end) })}
                  </span>
                ) : m.cancel_at_period_end ? (
                  t("membership.endsOn", { date: fmtDate(m.period_end) })
                ) : (
                  t("membership.renewsOn", { date: fmtDate(m.period_end) })
                )}
              </p>
            ) : null}
          </>
        ) : (
          <p className="mt-2 text-sm text-mist">{t("membership.noActive")}</p>
        )}
        <Link
          to={"/membership" as never}
          className="mt-3 inline-flex min-h-11 items-center text-xs font-semibold underline"
          data-testid="billing-change-plan"
        >
          {tier && tier !== "free" ? "Change or upgrade plan →" : "See plans →"}
        </Link>
        {m && tier && tier !== "free" && !m.cancel_at_period_end && m.status === "active" && m.provider === "hitpay" && Boolean((m as any).recurring_billing_id) ? (
          confirmCancelAutoRenew ? (
            <div
              data-testid="billing-cancel-confirm"
              className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-white/15 px-3 py-2 text-xs text-mist"
            >
              Turn off auto-renew? You keep your perks until the period ends, and you can turn it back on anytime.
              <button
                type="button"
                onClick={() => cancel.mutate(tier)}
                disabled={cancel.isPending}
                className="rounded-md border border-white/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-pearl hover:bg-white/10 disabled:opacity-60"
              >
                Yes, turn it off
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancelAutoRenew(false)}
                disabled={cancel.isPending}
                className="rounded-md border border-transparent px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-mist hover:bg-white/10 disabled:opacity-60"
              >
                Keep auto-renew
              </button>
            </div>
          ) : (
          <button
            onClick={() => setConfirmCancelAutoRenew(true)}
            disabled={cancel.isPending}
            className="mt-3 rounded-md border border-white/15 px-3 py-1.5 text-xs font-bold hover:bg-white/10 disabled:opacity-60"
          >
            {t("membership.cancelAutoRenew")}
          </button>
          )
        ) : null}
        {m?.cancel_at_period_end && m?.provider !== "gift" ? (
          <p className="mt-3 text-xs text-amber-200">{t("membership.autoRenewOff")}</p>
        ) : null}
      </section>

      {/* History */}
      <section className="rounded-2xl border border-white/10 bg-card/40">
        <header className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
          <Receipt className="h-4 w-4" />
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.22em]">History</h2>
        </header>
        {closeNotice ? (
          <p
            role={closeNotice.tone === "error" ? "alert" : "status"}
            data-testid="billing-close-notice"
            className={`border-b border-white/10 px-4 py-3 text-sm ${
              closeNotice.tone === "error" ? "text-rose-200" : "text-mist"
            }`}
          >
            {closeNotice.text}
            {closeNotice.action ? (
              <button
                type="button"
                data-testid="billing-close-notice-action"
                onClick={closeNotice.action.onClick}
                disabled={closeIntent.isPending}
                className="mt-2 rounded-md border border-white/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-pearl hover:bg-white/10 disabled:opacity-60"
              >
                {closeNotice.action.label}
              </button>
            ) : null}
          </p>
        ) : null}
        <ul className="divide-y divide-white/10">
          {hist.isLoading ? (
            <li className="p-4 text-sm text-mist">Loading…</li>
          ) : (hist.data ?? []).length === 0 ? (
            <li className="p-4 text-sm text-mist">No receipts yet.</li>
          ) : (
            (hist.data ?? []).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-[120px] text-mist">{fmtDate(row.occurred_at)}</div>
                <div className="font-bold uppercase">{row.tier}</div>
                <div className="text-mist">{row.cycle}</div>
                <div>{money(row.amount_cents, row.currency)}</div>
                <div className="text-mist">{row.provider}</div>
                <div className="ml-auto flex items-center gap-2">
                  <StatusPill status={row.status} />
                  {row.status === "pending" || row.status === "failed" ? (
                    <button
                      type="button"
                      data-testid={`close-checkout-${row.id}`}
                      disabled={closeIntent.isPending}
                      onClick={() => {
                        setCloseNotice(null);
                        setPendingCloseId((row as any).intent_id ?? row.id);
                      }}
                      className="rounded-md border border-white/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-mist hover:bg-white/10 disabled:opacity-60"
                    >
                      Close
                    </button>
                  ) : null}
                  {pendingCloseId === ((row as any).intent_id ?? row.id) ? (
                    <span
                      data-testid="billing-close-confirm"
                      className="flex flex-wrap items-center gap-2 text-[11px] text-mist"
                    >
                      Close this unfinished checkout? The row stays here as abandoned, and nothing is charged.
                      <button
                        type="button"
                        onClick={() => closeIntent.mutate((row as any).intent_id ?? row.id)}
                        disabled={closeIntent.isPending}
                        className="rounded-md border border-white/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-pearl hover:bg-white/10 disabled:opacity-60"
                      >
                        Yes, close
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingCloseId(null)}
                        disabled={closeIntent.isPending}
                        className="rounded-md border border-transparent px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-mist hover:bg-white/10 disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : null}
                </div>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
