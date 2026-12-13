/**
 * MEM-4 — /admin/memberships console.
 *
 * - Filter by tier/status, search by username/display_name
 * - KPI strip (MRR, active by tier, past_due, pending intents, 30d churn)
 * - Manual grant by user_id + tier
 * - Soft revoke (cancel auto-renew) or hard revoke (cancel now)
 * - Approve pending DuitNow yearly intents
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import {
  adminEndGift,
  adminListMembershipGrants,
  adminListMemberships,
  adminListPendingIntents,
  adminMembershipKpis,
  adminGrantTimedMembership,
  adminResolveMembershipTarget,
  adminRevokeMembership,
  adminResetTestMembership,
  adminListProviderSubscriptions,
  adminCancelProviderSubscription,
} from "@/lib/membership-admin.functions";
import { approveMembershipIntent } from "@/lib/membership-billing.functions";
import { describeMembershipIntentMoney } from "@/lib/membership-finance-read";

export const Route = createFileRoute("/admin/memberships")({
  component: AdminMembershipsRoute,
});

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-MY", { dateStyle: "medium" });
}

type TimedGrant = {
  user_id: string;
  tier: "plus" | "pro" | "elite";
  kind: "gift" | "trial";
  unit: "days" | "months";
  quantity: number;
  request_id: string;
  note?: string;
};

function AdminMembershipsRoute() {
  const qc = useQueryClient();
  const [tier, setTier] = useState<string>("");
  const [status, setStatus] = useState<string>("");
  const [q, setQ] = useState<string>("");
  const [showEnded, setShowEnded] = useState(false);
  const [ending, setEnding] = useState<string | null>(null);

  const listFn = useServerFn(adminListMemberships);
  const intentsFn = useServerFn(adminListPendingIntents);
  const kpiFn = useServerFn(adminMembershipKpis);
  const grantFn = useServerFn(adminGrantTimedMembership);
  const revokeFn = useServerFn(adminRevokeMembership);
  const grantsFn = useServerFn(adminListMembershipGrants);
  const endGiftFn = useServerFn(adminEndGift);
  const resetFn = useServerFn(adminResetTestMembership);
  const providerListFn = useServerFn(adminListProviderSubscriptions);
  const providerCancelFn = useServerFn(adminCancelProviderSubscription);

  // R192: opened when a revoke or reset is refused with membership_admin_provider_unverified.
  // The panel lists every provider row for the member and cancels only the row the admin picks.
  // It never chooses a row itself, and it changes no membership state.
  const [providerConflict, setProviderConflict] = useState<{
    user_id: string;
    tier?: "plus" | "pro" | "elite";
  } | null>(null);

  const providerRows = useQuery({
    queryKey: ["admin-mem-provider-rows", providerConflict?.user_id, providerConflict?.tier],
    enabled: !!providerConflict,
    queryFn: () =>
      providerListFn({
        data: { user_id: providerConflict!.user_id, ...(providerConflict!.tier ? { tier: providerConflict!.tier } : {}) },
      }),
  });

  const cancelProviderRow = useMutation({
    mutationFn: (vars: { user_id: string; recurring_billing_id: string }) =>
      providerCancelFn({ data: { ...vars, note: "admin resolved provider conflict" } }),
    onSuccess: () => {
      toast.success("Subscription cancelled at the provider");
      qc.invalidateQueries({ queryKey: ["admin-mem-provider-rows"] });
      qc.invalidateQueries({ queryKey: ["admin-mem-list"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not cancel that subscription"),
  });
  const approveFn = useServerFn(approveMembershipIntent);

  const kpi = useQuery({
    queryKey: ["admin-mem-kpi"],
    queryFn: () => kpiFn(),
    throwOnError: false,
  });

  const list = useQuery({
    queryKey: ["admin-mem-list", tier, status, q],
    queryFn: () =>
      listFn({
        data: {
          tier: (tier || undefined) as any,
          status: (status || undefined) as any,
          q: q || undefined,
        },
      }),
    throwOnError: false,
  });

  const intents = useQuery({
    queryKey: ["admin-mem-intents"],
    queryFn: () => intentsFn(),
    throwOnError: false,
  });

  const grants = useQuery({
    queryKey: ["admin-mem-grants", showEnded],
    queryFn: () => grantsFn({ data: { include_ended: showEnded } }),
    throwOnError: false,
  });

  const endGift = useMutation({
    mutationFn: (vars: { user_id: string; tier: "plus" | "pro" | "elite"; reason?: string }) =>
      endGiftFn({ data: vars }),
    onSuccess: () => {
      toast.success("Gift ended");
      setEnding(null);
      qc.invalidateQueries({ queryKey: ["admin-mem-grants"] });
      qc.invalidateQueries({ queryKey: ["admin-mem-list"] });
      qc.invalidateQueries({ queryKey: ["admin-mem-kpi"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not end the gift"),
  });

  // R173: Live Supabase Realtime updates for memberships & billing intents
  useEffect(() => {
    const invalidate = () => {
      void qc.invalidateQueries({ queryKey: ["admin-mem-kpi"] });
      void qc.invalidateQueries({ queryKey: ["admin-mem-list"] });
      void qc.invalidateQueries({ queryKey: ["admin-mem-intents"] });
      void qc.invalidateQueries({ queryKey: ["admin-mem-grants"] });
    };
    return createSafeChannel(
      "admin:memberships",
      (ch) =>
        ch
          .on("postgres_changes", { event: "*", schema: "public", table: "memberships" }, invalidate)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "membership_billing_intents" },
            invalidate,
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "membership_grants" },
            invalidate,
          ),
      (st) => {
        if (st === "SUBSCRIBED") invalidate();
      },
    );
  }, [qc]);

  const grant = useMutation({
    mutationFn: (vars: TimedGrant) => grantFn({ data: vars }),
    onSuccess: (result) => {
      toast.success(`Non-renewing membership ends ${fmtDate(result.expires_at)}`);
      // Grant, extend and end all change the same two things: the membership row and the
      // gift ledger behind the panel below. End already refreshed the ledger; grant and
      // extend did not, so a grant left the panel saying "No active gifts or trials" and a
      // top-up left the gift row showing the old end date next to a membership row showing
      // the new one. Keep the three paths invalidating the same keys or they will drift
      // apart again.
      qc.invalidateQueries({ queryKey: ["admin-mem-list"] });
      qc.invalidateQueries({ queryKey: ["admin-mem-kpi"] });
      qc.invalidateQueries({ queryKey: ["admin-mem-grants"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Grant failed"),
  });

  const revoke = useMutation({
    mutationFn: (vars: { user_id: string; tier: "plus" | "pro" | "elite"; hard: boolean }) =>
      revokeFn({ data: vars }),
    onSuccess: () => {
      toast.success("Updated");
      qc.invalidateQueries({ queryKey: ["admin-mem-list"] });
      qc.invalidateQueries({ queryKey: ["admin-mem-kpi"] });
    },
    onError: (e: any, vars: { user_id: string; tier: "plus" | "pro" | "elite"; hard: boolean }) => {
      const msg = String(e?.message ?? "");
      // The guard refused because the provider ledger cannot be resolved. Show the rows so the
      // admin can cancel the one they mean; do not retry with a guess.
      if (msg.includes("membership_admin_provider_unverified")) {
        setProviderConflict({ user_id: vars.user_id, tier: vars.tier });
        return;
      }
      toast.error(msg || "Revoke failed");
    },
  });

  const reset = useMutation({
    mutationFn: (user_id: string) => resetFn({ data: { user_id, note: "admin test reset" } }),
    onSuccess: () => {
      toast.success("Reset to Free");
      qc.invalidateQueries({ queryKey: ["admin-mem-list"] });
      qc.invalidateQueries({ queryKey: ["admin-mem-kpi"] });
    },
    onError: (e: any, user_id: string) => {
      const msg = String(e?.message ?? "");
      if (msg.includes("membership_admin_provider_unverified")) {
        setProviderConflict({ user_id });
        return;
      }
      toast.error(msg || "Reset failed");
    },
  });

  const approve = useMutation({
    mutationFn: (intent_id: string) => approveFn({ data: { intent_id } }),
    onSuccess: () => {
      toast.success("Intent approved");
      qc.invalidateQueries({ queryKey: ["admin-mem-intents"] });
      qc.invalidateQueries({ queryKey: ["admin-mem-list"] });
      qc.invalidateQueries({ queryKey: ["admin-mem-kpi"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Approve failed"),
  });

  const k = (kpi.data as any) ?? {};
  // A failed KPI read used to blank every tile into "Unavailable", which reads as a
  // dead panel rather than a failed read. Say it failed, keep whatever last loaded,
  // and give the reader a retry.
  const kpiStale = kpi.isError && !!kpi.data;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Memberships</h1>
          <p className="text-sm text-mist">Grant, revoke, approve manual receipts.</p>
        </div>
        <Link
          to={"/membership" as never}
          className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-gold hover:bg-gold/20"
        >
          View /membership
        </Link>
      </header>

      {/* KPI strip */}
      {kpi.isError ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
          <span>
            {kpiStale
              ? "Could not refresh the membership figures. These are the last values that loaded."
              : "Could not load the membership figures, so there are no numbers to show."}
          </span>
          <button
            type="button"
            onClick={() => kpi.refetch()}
            className="font-bold underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      ) : null}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-7">
        {[
          ["Live revenue", k.live_revenue_amount ?? "—"],
          ["Sandbox", k.sandbox_members ?? "—"],
          ["Grants", k.grant_members ?? "—"],
          ["Blocked accounts", k.reconciliation_blocked_accounts ?? "—"],
          ["Past due", k.past_due ?? "—"],
          ["Pending", k.pending_intents ?? "—"],
          ["Churn 30d", k.cancelled_30d ?? "—"],
        ].map(([label, value]) => (
          <div
            key={label as string}
            className="flex flex-col rounded-2xl border border-white/10 bg-white/5 p-3"
          >
            <div className="min-h-[2.4em] text-[10px] font-bold uppercase leading-[1.2] tracking-[0.18em] text-mist">
              {label as string}
            </div>
            <div className="mt-auto pt-1 font-display text-xl font-bold">{value as any}</div>
          </div>
        ))}
        <p className="col-span-2 text-[11px] text-mist md:col-span-7">
          Live revenue is the sum of reconciled live HitPay receipts — money actually collected, not
          a projection. Zero means nobody has paid yet. Sandbox members are test/demo and never
          revenue. Grants are manual and gifted memberships with no HitPay payment. Blocked accounts
          counts the accounts a staff grant or gift would be refused for right now, because a pending
          provider cancel, an active provider subscription, a pending or failed HitPay intent, or a
          HitPay membership row with no matching cancelled subscription still needs a human.
        </p>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <h2 className="font-display text-sm font-bold">Recorded recurring charges (last 30 days)</h2>
        <p className="mt-1 text-xs text-mist">V2 committed HitPay charge receipts only. Excludes sandbox, legacy and manual payments; not net revenue, payout or MRR.</p>
        {k.charge_receipts?.state === "available" ? (
          k.charge_receipts.rows.length ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {k.charge_receipts.rows.map((row: {currency:string;gross_recorded_cents:number;initial_charges:number;renewal_charges:number})=>(
                <div key={row.currency} className="rounded-xl border border-white/10 p-3">
                  <div className="font-display text-lg font-bold">{row.currency} {(row.gross_recorded_cents/100).toFixed(2)}</div>
                  <p className="text-xs text-mist">{row.initial_charges} initial / {row.renewal_charges} renewal</p>
                </div>
              ))}
            </div>
          ) : <p className="mt-3 text-sm text-mist">No committed live V2 receipts in this period.</p>
        ) : <p className="mt-3 text-sm text-mist">Charge receipt evidence unavailable.</p>}
      </section>

      {/* R191: gifts and trials — every one has a giver, an expiry and a revoke */}
      <section className="rounded-2xl border border-gold/30 bg-gold/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.2em] text-gold">
              Gifts and trials
            </h2>
            <p className="mt-1 text-xs text-mist">
              Non-renewing, capped at 12 months, never counted as revenue. The member sees who
              gifted it and the end date; the note stays internal.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-mist">
            <input
              type="checkbox"
              checked={showEnded}
              onChange={(e) => setShowEnded(e.target.checked)}
            />
            Show ended
          </label>
        </div>
        <div className="mt-3 divide-y divide-white/10">
          {grants.isError ? (
            <p className="py-3 text-sm text-amber-200">
              Gifts unavailable. Retry after the source recovers.
            </p>
          ) : grants.isLoading ? (
            <p className="py-3 text-sm text-mist">Loading gifts...</p>
          ) : (grants.data ?? []).length === 0 ? (
            <p className="py-3 text-sm text-mist">No active gifts or trials.</p>
          ) : (
            (grants.data ?? []).map((g: any) => (
              <div key={g.grant_id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="font-bold">@{g.username ?? g.user_id.slice(0, 8)}</span>
                <span className="uppercase">{g.tier}</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase">
                  {g.kind}
                </span>
                <span className="text-mist">
                  {g.gifter_username ? `from @${g.gifter_username}` : "automated"}
                </span>
                <span className="text-mist">ends {fmtDate(g.expires_at)}</span>
                {g.note_internal ? (
                  <span
                    className="max-w-[240px] truncate text-xs text-mist"
                    title={g.note_internal}
                  >
                    note: {g.note_internal}
                  </span>
                ) : null}
                {g.is_active ? (
                  ending === g.grant_id ? (
                    <span className="ml-auto flex items-center gap-2">
                      <span className="text-xs text-amber-200">
                        End this gift now? Perks hide immediately; data is kept.
                      </span>
                      <button
                        onClick={() =>
                          endGift.mutate({
                            user_id: g.user_id,
                            tier: g.tier,
                            reason: "Ended by admin",
                          })
                        }
                        disabled={endGift.isPending}
                        className="rounded-full bg-rose-500/80 px-3 py-1 text-xs font-bold uppercase text-onyx hover:bg-rose-400 disabled:opacity-60"
                      >
                        End gift
                      </button>
                      <button
                        onClick={() => setEnding(null)}
                        className="rounded-full border border-white/20 px-3 py-1 text-xs font-bold uppercase hover:bg-white/10"
                      >
                        Keep
                      </button>
                    </span>
                  ) : (
                    <button
                      onClick={() => setEnding(g.grant_id)}
                      className="ml-auto rounded-md border border-amber-400/40 px-2 py-1 text-xs text-amber-200 hover:bg-amber-500/10"
                    >
                      End gift now
                    </button>
                  )
                ) : (
                  <span className="ml-auto text-xs text-mist">
                    {g.revoked_at ? `revoked ${fmtDate(g.revoked_at)}` : "expired"}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </section>


      {/* Pending intents */}
      <section className="rounded-2xl border border-amber-400/30 bg-amber-500/5 p-4">
        <h2 className="font-display text-sm font-bold uppercase tracking-[0.2em] text-amber-200">
          Pending DuitNow receipts
        </h2>
        <div className="mt-3 divide-y divide-white/10">
          {intents.isError ? (
            <p className="py-3 text-sm text-amber-200">Pending receipts unavailable. Retry after the source recovers.</p>
          ) : intents.isLoading ? (
            <p className="py-3 text-sm text-mist">Loading pending receipts...</p>
          ) : (intents.data ?? []).length === 0 ? (
            <p className="py-3 text-sm text-mist">No pending receipts.</p>
          ) : (
            (intents.data ?? []).map((row: any) => (
              <div key={row.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="font-mono text-xs text-mist">{row.id.slice(0, 8)}</span>
                <span className="font-bold">
                  @{row.profile?.username ?? row.user_id.slice(0, 8)}
                </span>
                <span className="uppercase">{row.tier}</span>
                <span className="text-mist">{row.cycle}</span>
                <span>{describeMembershipIntentMoney(row).amount}</span>
                <span className="text-mist">Mode: {describeMembershipIntentMoney(row).mode}</span>
                <span className="text-mist">ref: {row.provider_ref ?? "—"}</span>
                <button
                  onClick={() => {
                    // Paid-tier grants on one blind click with no proof shown.
                    // Require an explicit confirm naming who gets what.
                    if (
                      !window.confirm(
                        `Approve ${row.tier.toUpperCase()} (${row.cycle}) for @${row.profile?.username ?? row.user_id.slice(0, 8)} at ${describeMembershipIntentMoney(row).amount} (mode: ${describeMembershipIntentMoney(row).mode})? Verify payment proof before approving.`,
                      )
                    ) {
                      return;
                    }
                    approve.mutate(row.id);
                  }}
                  disabled={approve.isPending}
                  className="ml-auto rounded-full bg-emerald-500/80 px-3 py-1 text-xs font-bold uppercase text-onyx hover:bg-emerald-400 disabled:opacity-60"
                >
                  Approve
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Filters + manual grant */}
      <section className="grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="flex flex-wrap gap-2">
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm"
          >
            <option value="">All tiers</option>
            <option value="plus">Plus</option>
            <option value="pro">Pro</option>
            <option value="elite">Elite</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="past_due">Past due</option>
            <option value="cancelled">Cancelled</option>
            <option value="expired">Expired</option>
          </select>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search username / name"
            className="min-w-[200px] flex-1 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-sm"
          />
        </div>
        <ManualGrant onGrant={(v) => grant.mutate(v)} pending={grant.isPending} />
      </section>

      {/* List */}
      <section className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="min-w-full text-sm">
          <thead className="bg-white/5 text-left text-[10px] uppercase tracking-wider text-mist">
            <tr>
              <th className="px-3 py-2">User</th>
              <th className="px-3 py-2">Tier</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Period end</th>
              <th className="px-3 py-2">Provider</th>
              <th className="px-3 py-2">Auto-renew</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {list.isLoading ? (
              <tr>
                <td colSpan={7} className="p-4 text-center text-mist">
                  Loading…
                </td>
              </tr>
            ) : (list.data ?? []).length === 0 ? (
              <tr>
                <td colSpan={7} className="p-4 text-center text-mist">
                  No memberships match.
                </td>
              </tr>
            ) : (
              (list.data ?? []).map((r: any) => (
                <tr key={r.id} className="hover:bg-white/[0.03]">
                  <td className="px-3 py-2">
                    <div className="font-medium">@{r.username ?? r.user_id.slice(0, 8)}</div>
                    {r.display_name ? (
                      <div className="text-xs text-mist">{r.display_name}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 uppercase">{r.tier}</td>
                  <td className="px-3 py-2">
                    {(() => {
                      const eff = r.effective_status ?? r.status;
                      const cls =
                        eff === "active"
                          ? "rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300"
                          : eff === "past_due"
                            ? "rounded-full bg-rose-500/15 px-2 py-0.5 text-xs text-rose-200"
                            : eff === "cancelled"
                              ? "rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-200"
                              : "rounded-full bg-white/10 px-2 py-0.5 text-xs text-mist";
                      return <span className={cls}>{eff}</span>;
                    })()}
                  </td>
                  <td className="px-3 py-2 text-mist">{fmtDate(r.period_end)}</td>
                  <td className="px-3 py-2 text-mist">{r.provider}</td>
                  {/* A gift never renews: the gift path writes cancel_at_period_end false and
                      no provider agreement exists to charge. Reading the flag alone made a
                      non-renewing gift display "on" with a Cancel control that would have set a
                      flag on something that can never renew, so the provider decides first and
                      the flag only decides for the providers that actually bill. */}
                  <td className="px-3 py-2 text-mist">
                    {r.provider === "gift" ? "—" : r.cancel_at_period_end ? "off" : "on"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {r.provider !== "gift" &&
                    !r.cancel_at_period_end &&
                    (r.effective_status ?? r.status) === "active" ? (
                      <button
                        className="rounded-md border border-white/15 px-2 py-1 text-xs hover:bg-white/5"
                        title="Stops future charges. Member keeps features until period_end."
                        onClick={() => {
                          if (
                            !confirm(
                              "Cancel auto-renew? Member keeps features until period_end; no further charges.",
                            )
                          )
                            return;
                          revoke.mutate({ user_id: r.user_id, tier: r.tier, hard: false });
                        }}
                      >
                        Cancel auto-renew
                      </button>
                    ) : (
                      <span className="text-xs text-mist">auto-renew off</span>
                    )}
                    <button
                      className="ml-2 rounded-md border border-amber-400/40 px-2 py-1 text-xs text-amber-200 hover:bg-amber-500/10"
                      title="Immediate hard revoke. Hides features now, keeps data, cancels recurring billing, clears Playbook."
                      onClick={() => {
                        if (
                          !confirm(
                            "Reset this user to Free?\n\n• Features hide immediately\n• Data is kept\n• Recurring billing is cancelled\n• Playbook clears on next page load",
                          )
                        )
                          return;
                        reset.mutate(r.user_id);
                      }}
                    >
                      Reset to Free
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {providerConflict && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Provider billing conflict"
        >
          <div className="w-full max-w-2xl space-y-3 rounded-2xl border border-amber-400/40 bg-onyx p-4 text-pearl">
            <div>
              <h2 className="font-display text-lg font-bold">Provider billing conflict</h2>
              <p className="mt-1 text-xs leading-relaxed text-mist">
                The change was refused because the provider ledger for this member cannot be resolved
                automatically. <strong>Nothing has been cancelled.</strong> Cancel the exact subscription
                you mean below, then close this and press the same button again.
              </p>
            </div>
            {providerRows.isLoading && <p className="text-xs text-mist">Loading provider rows…</p>}
            {providerRows.isError && (
              <p className="text-xs text-rose-300">
                Could not read the provider rows: {(providerRows.error as any)?.message ?? "unknown error"}
              </p>
            )}
            {providerRows.data?.blocked && (
              <p className="rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200">
                {providerRows.data.active_count} active rows. The revoke stays blocked until at most one
                usable row remains.
              </p>
            )}
            <ul className="divide-y divide-white/10 rounded-md border border-white/10">
              {(providerRows.data?.rows ?? []).map((r: any) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-2 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold uppercase tracking-wide">
                      {r.tier} · {r.status}
                    </div>
                    <div className="truncate text-mist">
                      {r.recurring_billing_id ? r.recurring_billing_id : "(no provider reference)"}
                    </div>
                    {r.problem && (
                      <div className="text-rose-300">
                        {r.problem === "no_provider_reference"
                          ? "No usable recurring_billing_id - cannot be cancelled at the provider"
                          : "Duplicate active subscription for this tier"}
                      </div>
                    )}
                  </div>
                  {r.status === "active" && r.recurring_billing_id ? (
                    <button
                      className="shrink-0 rounded-md border border-white/15 px-2 py-1 text-xs hover:bg-white/5"
                      disabled={cancelProviderRow.isPending}
                      onClick={() => {
                        if (
                          !confirm(
                            `Cancel the ${r.tier} subscription ${r.recurring_billing_id} at the provider?\n\nThis cancels one subscription only. The member keeps access until the period ends.`,
                          )
                        )
                          return;
                        cancelProviderRow.mutate({
                          user_id: providerConflict.user_id,
                          recurring_billing_id: r.recurring_billing_id,
                        });
                      }}
                    >
                      Cancel this subscription
                    </button>
                  ) : null}
                </li>
              ))}
              {(providerRows.data?.rows ?? []).length === 0 && !providerRows.isLoading && (
                <li className="px-2 py-2 text-xs text-mist">No provider rows for this member.</li>
              )}
            </ul>
            <div className="flex justify-end">
              <button
                className="rounded-md border border-white/15 px-3 py-1.5 text-xs hover:bg-white/5"
                onClick={() => setProviderConflict(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ManualGrant({
  onGrant,
  pending,
}: {
  onGrant: (v: TimedGrant) => void;
  pending: boolean;
}) {
  const [userId, setUserId] = useState("");
  const [tier, setTier] = useState<"plus" | "pro" | "elite">("plus");
  const [kind, setKind] = useState<"gift" | "trial">("gift");
  const [trialDays, setTrialDays] = useState(7);
  const [preset, setPreset] = useState("1_months");
  const [customDays, setCustomDays] = useState(30);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<{
    id: string;
    username: string | null;
    display_name: string | null;
    identifier: string;
  } | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const lookup = useServerFn(adminResolveMembershipTarget);
  const trimmed = userId.trim();
  const clean = trimmed.replace(/^@/, "");
  const validInput = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)
    || /^[a-z0-9_-]{2,60}$/i.test(clean);
  const invalid = trimmed.length > 0 && !validInput;
  const chosen = kind === "trial" ? `${trialDays}_days` : preset;
  const [rawQuantity, rawUnit] = chosen === "custom_days"
    ? [String(customDays), "days"]
    : chosen.split("_");
  const quantity = Number(rawQuantity);
  const unit = rawUnit === "months" ? "months" : "days";
  const periodValid = Number.isSafeInteger(quantity) && quantity >= 1 &&
    (unit === "months" ? quantity <= 12 : quantity <= 366) &&
    (kind !== "trial" || (unit === "days" && quantity <= 30));
  const unitLabel = unit === "days" ? (quantity === 1 ? "day" : "days")
    : (quantity === 1 ? "month" : "months");
  const periodLabel = kind === "trial" ? `${quantity}-day free trial`
    : `${quantity} ${unitLabel} gift`;
  return (
    <form
      className="flex flex-wrap items-start gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/5 p-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!validInput) {
          setError("Enter an exact @username or user UUID; names can match multiple accounts.");
          return;
        }
        setError(null);
        if (!periodValid) {
          setError("Pick a period of 1–366 days or 1–12 months (trials 1–30 days).");
          return;
        }
        if (!resolved || resolved.identifier !== trimmed.toLowerCase()) {
          setLookingUp(true);
          setResolved(null);
          try {
            const target = await lookup({ data: { identifier: trimmed } });
            setResolved({ ...target, identifier: trimmed.toLowerCase() });
          } catch (error) {
            setError(error instanceof Error ? error.message : "Could not find that exact user.");
          } finally {
            setLookingUp(false);
          }
          return;
        }
        if (!window.confirm(
          `Grant ${tier.toUpperCase()} (${periodLabel}) to @${resolved.username ?? "no-handle"} (${resolved.display_name ?? "Player"})?\n\nImmutable account ID: ${resolved.id}\n\nThis is non-renewing and creates no HitPay charge. Existing paid subscriptions must be cancelled separately; this grant will REFUSE while a HitPay agreement is active.`,
        )) return;
        onGrant({ user_id: resolved.id, tier, kind, unit, quantity,
          request_id: window.crypto.randomUUID(), note: note || undefined });
        setResolved(null);
      }}
    >
      <div className="flex flex-col">
        <input
          value={userId}
          onChange={(e) => {
            setUserId(e.target.value);
            setResolved(null);
            if (error) setError(null);
          }}
          placeholder="Exact @username or user UUID"
          aria-label="Exact unique username or user UUID"
          aria-invalid={invalid || !!error}
          aria-describedby="manual-grant-user-id-error"
          className={`w-[280px] rounded-md border bg-white/5 px-2 py-1.5 text-xs ${
            invalid || error ? "border-red-400/60" : "border-white/15"
          }`}
        />
        {(invalid || error) && (
          <p id="manual-grant-user-id-error" className="mt-1 text-[11px] text-red-300">
            {error ?? "Enter a complete @username or UUID."}
          </p>
        )}
        {resolved && (
          <div role="status" className="mt-2 max-w-[300px] rounded-lg border border-emerald-400/40 bg-emerald-400/10 p-2 text-[11px]">
            <strong>Found exact account: @{resolved.username ?? "no-handle"}</strong>
            <span className="block">{resolved.display_name ?? "Player"}</span>
            <span className="block break-all font-mono text-mist">UUID: {resolved.id}</span>
          </div>
        )}
        <p className="mt-1 max-w-[300px] text-[10px] text-mist">Search exact ID first; verify the returned UUID before granting. No partial-name grants.</p>
      </div>
      <select
        value={tier}
        onChange={(e) => setTier(e.target.value as any)}
        className="rounded-md border border-white/15 bg-white/5 px-2 py-1.5 text-xs"
      >
        <option value="plus">Plus</option>
        <option value="pro">Pro</option>
        <option value="elite">Elite</option>
      </select>
      <label className="flex flex-col gap-1 text-[11px] font-semibold text-mist">
        Grant type
        <select aria-label="Grant type" value={kind}
          onChange={(e) => setKind(e.target.value as "gift" | "trial")}
          className="min-h-10 rounded-md border border-white/15 bg-onyx px-2 text-xs text-pearl">
          <option value="gift">Non-renewing gift</option>
          <option value="trial">Free trial (non-renewing)</option>
        </select>
      </label>
      {kind === "trial" && (
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-mist">
          Trial duration
          <select aria-label="Trial duration" value={trialDays}
            onChange={(e) => setTrialDays(Number(e.target.value))}
            className="min-h-10 rounded-md border border-white/15 bg-onyx px-2 text-xs text-pearl">
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
          </select>
        </label>
      )}
      {kind === "gift" && (
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-mist">
          Grant period
          <select aria-label="Grant period" value={preset}
            onChange={(e) => setPreset(e.target.value)}
            className="min-h-10 rounded-md border border-white/15 bg-onyx px-2 text-xs text-pearl">
            <option value="1_days">1 day</option>
            <option value="7_days">7 days</option>
            <option value="14_days">14 days</option>
            <option value="30_days">30 days</option>
            <option value="1_months">1 month</option>
            <option value="3_months">1 quarter (3 months)</option>
            <option value="6_months">2 quarters (6 months)</option>
            <option value="12_months">1 year</option>
            <option value="custom_days">Custom days</option>
          </select>
        </label>
      )}
      {kind === "gift" && preset === "custom_days" && (
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-mist">
          Custom days (1–366)
          <input inputMode="numeric" type="number" min={1} max={366} step={1}
            aria-label="Custom grant days" value={customDays}
            onChange={(e) => setCustomDays(Number(e.target.value))}
            className="w-28 min-h-10 rounded-md border border-white/15 bg-onyx px-2 text-xs text-pearl" />
        </label>
      )}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="note (optional)"
        className="w-[160px] rounded-md border border-white/15 bg-white/5 px-2 py-1.5 text-xs"
      />
      <button
        type="submit"
        disabled={pending || lookingUp || !validInput || !periodValid}
        className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-bold uppercase text-onyx hover:bg-emerald-400 disabled:opacity-60"
      >
        {lookingUp ? "Checking…" : resolved ? "Confirm grant" : "Find account"}
      </button>
    </form>
  );
}
