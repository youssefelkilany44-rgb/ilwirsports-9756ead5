import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Plus, Loader2, Check, X, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { requireAuthClient } from "@/lib/require-auth-client";
import { getClubDetail } from "@/lib/clubs.functions";
import {
  listClubPlans,
  upsertClubPlan,
  deleteClubPlan,
  listClubMemberships,
  approveClubMembership,
  rejectClubMembership,
} from "@/lib/club-fees.functions";

export const Route = createFileRoute("/clubs_/$clubId/manage")({
  beforeLoad: async ({ location }) => requireAuthClient({ from: location.href }),
  component: ManageClubPage,
});

function fmt(c: number, cur: string) {
  return new Intl.NumberFormat("en-SG", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(
    c / 100,
  );
}

type PlanDraft = {
  id?: string;
  name: string;
  description: string;
  feeCents: number;
  currency: string;
  period: "one_time" | "monthly" | "yearly";
  active: boolean;
};

const EMPTY: PlanDraft = {
  name: "",
  description: "",
  feeCents: 0,
  currency: "SGD",
  period: "monthly",
  active: true,
};

function ManageClubPage() {
  const { clubId } = Route.useParams();
  const qc = useQueryClient();
  const getDetail = useServerFn(getClubDetail);
  const listPlans = useServerFn(listClubPlans);
  const upsert = useServerFn(upsertClubPlan);
  const del = useServerFn(deleteClubPlan);
  const listMems = useServerFn(listClubMemberships);
  const approve = useServerFn(approveClubMembership);
  const reject = useServerFn(rejectClubMembership);

  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [memTab, setMemTab] = useState<"pending_payment" | "active" | "expired" | "all">(
    "pending_payment",
  );

  const detail = useQuery({
    queryKey: ["club", clubId],
    queryFn: () => getDetail({ data: { id: clubId } }),
  });
  const isAdmin = detail.data?.meRole === "owner" || detail.data?.meRole === "admin";

  const plansQ = useQuery({
    queryKey: ["club-plans", clubId, "manage"],
    queryFn: () => listPlans({ data: { clubId, includeInactive: true } }),
    enabled: !!isAdmin,
  });
  const memsQ = useQuery({
    queryKey: ["club-memberships", clubId, memTab],
    queryFn: () => listMems({ data: { clubId, status: memTab } }),
    enabled: !!isAdmin,
  });

  if (detail.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center text-mist">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }
  if (!isAdmin) {
    return (
      <div className="grid min-h-screen place-items-center p-8 text-center text-mist">
        <div>
          <p className="mb-3">Only club owners or admins can manage this club.</p>
          <Link to="/clubs/$clubId" params={{ clubId }} className="text-emerald-glow underline">
            Back to club
          </Link>
        </div>
      </div>
    );
  }

  async function savePlan() {
    if (!draft) return;
    if (!draft.name.trim()) {
      toast.error("Name is required");
      return;
    }
    try {
      await upsert({
        data: {
          id: draft.id,
          clubId,
          name: draft.name.trim(),
          description: draft.description.trim() || undefined,
          feeCents: Math.max(0, Math.round(draft.feeCents)),
          currency: draft.currency,
          period: draft.period,
          active: draft.active,
        },
      });
      toast.success(draft.id ? "Plan updated" : "Plan created");
      setDraft(null);
      qc.invalidateQueries({ queryKey: ["club-plans", clubId] });
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    }
  }

  async function removePlan(id: string) {
    if (!confirm("Delete this plan?")) return;
    try {
      await del({ data: { id } });
      qc.invalidateQueries({ queryKey: ["club-plans", clubId] });
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    }
  }

  async function doApprove(mid: string) {
    try {
      await approve({ data: { membershipId: mid } });
      toast.success("Approved — member is now active");
      qc.invalidateQueries({ queryKey: ["club-memberships", clubId] });
      qc.invalidateQueries({ queryKey: ["club", clubId] });
    } catch (e: any) {
      toast.error(e?.message ?? "Approval failed");
    }
  }

  async function doReject(mid: string) {
    try {
      await reject({ data: { membershipId: mid } });
      qc.invalidateQueries({ queryKey: ["club-memberships", clubId] });
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    }
  }

  return (
    <div className="min-h-screen bg-background pb-28">
      <header className="flex items-center gap-3 border-b border-border px-5 py-4">
        <Link
          to="/clubs/$clubId"
          params={{ clubId }}
          className="grid h-9 w-9 place-items-center rounded-full border border-border text-mist"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="font-display text-lg font-bold text-pearl">Manage console</h1>
          <p className="text-[11px] text-mist">Fee plans · paid memberships</p>
        </div>
      </header>

      {/* FEE PLANS */}
      <section className="px-5 pt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-pearl">Fee plans</h2>
          <button
            onClick={() => setDraft({ ...EMPTY })}
            className="flex items-center gap-1 rounded-full bg-gradient-emerald px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
          >
            <Plus className="h-3 w-3" /> New plan
          </button>
        </div>

        {plansQ.isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin text-mist" />
        ) : (plansQ.data?.plans ?? []).length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
            No plans yet. Free join is the default.
          </p>
        ) : (
          <ul className="space-y-2">
            {plansQ.data!.plans.map((p: any) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-2xl border border-border bg-card p-3"
              >
                <div>
                  <p className="text-sm font-bold text-pearl">
                    {p.name}{" "}
                    {!p.active && (
                      <span className="ml-1 rounded-full bg-mist/15 px-2 py-0.5 text-[9px] uppercase tracking-[0.22em] text-mist">
                        inactive
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-mist">
                    {fmt(p.fee_cents, p.currency)} · {p.period}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      setDraft({
                        id: p.id,
                        name: p.name,
                        description: p.description ?? "",
                        feeCents: p.fee_cents,
                        currency: p.currency,
                        period: p.period,
                        active: p.active,
                      })
                    }
                    className="rounded-full border border-border px-3 py-1.5 text-[10px] uppercase tracking-[0.22em] text-mist"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => removePlan(p.id)}
                    className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist"
                    aria-label="Delete plan"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* MEMBERSHIPS */}
      <section className="px-5 pt-8">
        <h2 className="mb-3 font-display text-base font-bold text-pearl">Paid memberships</h2>
        <div className="mb-3 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(["pending_payment", "active", "expired", "all"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setMemTab(t)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] ${
                memTab === t ? "bg-pearl text-onyx" : "border border-border bg-card text-mist"
              }`}
            >
              {t === "pending_payment" ? "pending" : t}
            </button>
          ))}
        </div>

        {memsQ.isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin text-mist" />
        ) : (memsQ.data?.memberships ?? []).length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
            Nothing here.
          </p>
        ) : (
          <ul className="space-y-2">
            {memsQ.data!.memberships.map((m: any) => (
              <li key={m.id} className="rounded-2xl border border-border bg-card p-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-core/20 text-[12px] font-bold text-emerald-glow">
                    {m.profile?.display_name?.[0]?.toUpperCase() ?? "?"}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-pearl">{m.profile?.display_name ?? "Player"}</p>
                    <p className="text-[11px] text-mist">
                      {m.plan?.name ?? "—"} · {m.plan ? fmt(m.plan.fee_cents, m.plan.currency) : ""}
                    </p>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-mist">
                      {m.payment_method === "duitnow_receipt" ? "DuitNow" : "HitPay"} · ref{" "}
                      <span className="text-pearl">{m.payment_ref}</span>
                    </p>
                  </div>
                  {m.status === "pending_payment" ? (
                    <div className="flex gap-1">
                      <button
                        onClick={() => doApprove(m.id)}
                        aria-label="Approve"
                        className="grid h-9 w-9 place-items-center rounded-full bg-emerald-core text-onyx"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => doReject(m.id)}
                        aria-label="Reject"
                        className="grid h-9 w-9 place-items-center rounded-full border border-border text-mist"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <span className="rounded-full bg-mist/15 px-2 py-1 text-[9px] uppercase tracking-[0.22em] text-mist">
                      {m.status}
                    </span>
                  )}
                </div>
                {m.expires_at && (
                  <p className="mt-2 text-[10px] uppercase tracking-[0.22em] text-mist">
                    expires {new Date(m.expires_at).toLocaleDateString()}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* PLAN EDITOR */}
      {draft && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-md sm:items-center">
          <div className="relative w-full max-w-md rounded-t-3xl border border-border bg-card p-5 sm:rounded-3xl">
            <button
              onClick={() => setDraft(null)}
              aria-label="Close"
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full border border-border text-mist"
            >
              <X className="h-4 w-4" />
            </button>
            <h3 className="font-display text-lg font-bold text-pearl">
              {draft.id ? "Edit plan" : "New plan"}
            </h3>
            <div className="mt-4 space-y-3">
              <input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="Plan name (e.g. Monthly Member)"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
              />
              <textarea
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                rows={2}
                placeholder="Description (optional)"
                className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
              />
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-[10px] uppercase tracking-[0.22em] text-mist">Fee</label>
                  <div className="mt-1 flex overflow-hidden rounded-xl border border-border bg-background">
                    <span className="grid w-14 place-items-center text-[11px] text-mist">{draft.currency}</span>
                    <input
                      type="number"
                      min={0}
                      value={(draft.feeCents / 100).toString()}
                      onChange={(e) =>
                        setDraft({ ...draft, feeCents: Math.round((Number(e.target.value) || 0) * 100) })
                      }
                      className="flex-1 bg-transparent px-3 py-2 text-sm text-pearl focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-[0.22em] text-mist">Period</label>
                  <select
                    value={draft.period}
                    onChange={(e) => setDraft({ ...draft, period: e.target.value as any })}
                    className="mt-1 rounded-xl border border-border bg-background px-3 py-2 text-sm text-pearl focus:border-emerald-core focus:outline-none"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="one_time">One-time</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-[12px] text-mist">
                <input
                  type="checkbox"
                  checked={draft.active}
                  onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                />
                Active (visible to joiners)
              </label>
              <button
                onClick={savePlan}
                className="mt-2 w-full rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
              >
                {draft.id ? "Save changes" : "Create plan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
