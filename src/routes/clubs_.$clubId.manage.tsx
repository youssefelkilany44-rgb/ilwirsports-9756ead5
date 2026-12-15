import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Plus,
  Loader2,
  Check,
  X,
  Trash2,
  Trophy,
  ListOrdered,
  Crown,
  Users,
  Shield,
} from "lucide-react";
import { toast } from "sonner";
import { requireAuthClient } from "@/lib/require-auth-client";
import { useAuth } from "@/lib/auth";
import {
  getClubDetail,
  updateMemberRole,
  transferClubOwnership,
  removeClubMember,
  deleteClub,
} from "@/lib/clubs.functions";
import { ClubJoinRequests } from "@/components/clubs/ClubJoinRequests";
import {
  JOIN_POLICIES,
  setClubJoinPolicy,
  type ClubJoinPolicy,
} from "@/lib/club-join-requests.functions";
import { ClubMemberRow } from "@/components/clubs/ClubMemberRow";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import {
  listClubPlans,
  upsertClubPlan,
  deleteClubPlan,
  listClubMemberships,
  approveClubMembership,
  rejectClubMembership,
} from "@/lib/club-fees.functions";
import { MembershipRow } from "@/components/clubs/MembershipRow";

import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { EarningsTab } from "@/components/organizer/EarningsTab";
import { useMembership } from "@/hooks/use-membership";
import { track } from "@/lib/analytics";
import { clubConsoleReturnTo, upgradeCtaAnalyticsPayload } from "@/lib/club-console-helpers";
import { BackButton } from "@/components/navigation/BackButton";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/clubs_/$clubId/manage")({
  beforeLoad: async ({ location }) => requireAuthClient({ from: location.href }),
  component: ManageClubPage,
});

function fmt(c: number, cur: string) {
  // Format in the currency's own locale — MYR renders as RM, matching every
  // other pricing surface (spec 008 SC-006).
  const locale = cur === "MYR" ? "en-MY" : cur === "SGD" ? "en-SG" : "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: cur,
    maximumFractionDigits: 0,
  }).format(c / 100);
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

export const EMPTY: PlanDraft = {
  name: "",
  description: "",
  feeCents: 0,
  currency: "MYR",
  period: "monthly",
  active: true,
};

export function ManageClubPage() {
  const { clubId } = Route.useParams();
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const getDetail = useServerFn(getClubDetail);
  const setPolicyFn = useServerFn(setClubJoinPolicy);
  const listPlans = useServerFn(listClubPlans);
  const upsert = useServerFn(upsertClubPlan);
  const del = useServerFn(deleteClubPlan);
  const listMems = useServerFn(listClubMemberships);
  const approve = useServerFn(approveClubMembership);
  const reject = useServerFn(rejectClubMembership);
  const setRole = useServerFn(updateMemberRole);
  const transferOwner = useServerFn(transferClubOwnership);
  const removeMember = useServerFn(removeClubMember);
  const destroyClub = useServerFn(deleteClub);
  const { user } = useAuth();
  const [confirmAction, setConfirmAction] = useState<{
    kind: "transfer" | "remove";
    userId: string;
    name: string;
  } | null>(null);
  // Danger zone: deleting a club is irreversible, so the typed confirmation
  // holds the club name the viewer must reproduce before the button arms.
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [deleteName, setDeleteName] = useState("");
  const [deleting, setDeleting] = useState(false);

  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [memTab, setMemTab] = useState<"pending_payment" | "active" | "expired" | "all">(
    "pending_payment",
  );

  const detail = useQuery({
    queryKey: ["club", clubId],
    queryFn: () => getDetail({ data: { id: clubId } }),
  });
  // Authority-first with the legacy role fallback: an owner recognised via
  // `clubs.owner_id` (no membership row) still opens their own console.
  const detailAuthority = (detail.data as any)?.authority as string | undefined;
  const detailMeRole = (detail.data as any)?.meRole as string | null | undefined;
  const isAdmin =
    detailAuthority === "owner" ||
    detailAuthority === "admin" ||
    detailMeRole === "owner" ||
    detailMeRole === "admin";
  const isOwner = detailAuthority === "owner" || detailMeRole === "owner";
  const setPolicy = useMutation({
    mutationFn: (policy: ClubJoinPolicy) =>
      setPolicyFn({ data: { clubId: clubUuid ?? clubId, policy } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["club", clubId] });
      toast.success("Join policy updated");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not update the join policy"),
  });
  const clubUuid = (detail.data?.club as { id?: string } | undefined)?.id;

  const roleMut = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: "admin" | "member" }) =>
      setRole({ data: { clubId: clubUuid!, userId, role } }),
    onSuccess: (_res, vars) => {
      toast.success(vars.role === "admin" ? "Promoted to vice-captain" : "Changed to member");
      qc.invalidateQueries({ queryKey: ["club", clubId] });
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Could not update role");
    },
  });

  const transferMut = useMutation({
    mutationFn: (userId: string) =>
      transferOwner({ data: { clubId: clubUuid!, newOwnerId: userId } }),
    onSuccess: () => {
      toast.success("Ownership transferred — you are now a vice-captain");
      qc.invalidateQueries({ queryKey: ["club", clubId] });
      setConfirmAction(null);
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Could not transfer ownership");
    },
  });

  const removeMut = useMutation({
    mutationFn: (userId: string) => removeMember({ data: { clubId: clubUuid!, userId } }),
    onSuccess: () => {
      toast.success("Member removed");
      qc.invalidateQueries({ queryKey: ["club", clubId] });
      setConfirmAction(null);
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Could not remove member");
    },
  });

  const roleBusy = roleMut.isPending || transferMut.isPending || removeMut.isPending;

  const plansQ = useQuery({
    queryKey: ["club-plans", clubUuid, "manage"],
    queryFn: () => listPlans({ data: { clubId: clubUuid!, includeInactive: true } }),
    enabled: !!isAdmin && !!clubUuid,
  });
  const memsQ = useQuery({
    queryKey: ["club-memberships", clubUuid, memTab],
    queryFn: () => listMems({ data: { clubId: clubUuid!, status: memTab } }),
    enabled: !!isAdmin && !!clubUuid,
  });

  const membership = useMembership();
  const { tier } = membership;
  const isFreeTier = membership.isResolved && tier === "free";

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

  const club: any = detail.data?.club ?? {};
  const memberCount = (detail.data?.members ?? []).length;
  const pendingCount = (memsQ.data?.memberships ?? []).filter(
    (m: any) => m.status === "pending_payment",
  ).length;

  async function savePlan() {
    if (!draft) return;
    if (!clubUuid) return;
    if (!draft.name.trim()) {
      toast.error("Name is required");
      return;
    }
    try {
      await upsert({
        data: {
          id: draft.id,
          clubId: clubUuid,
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
      qc.invalidateQueries({ queryKey: ["club-plans", clubUuid] });
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    }
  }

  async function removePlan(id: string) {
    if (!window.confirm("Delete this plan?")) return;
    try {
      await del({ data: { id } });
      qc.invalidateQueries({ queryKey: ["club-plans", clubUuid] });
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    }
  }

  async function doApprove(mid: string) {
    try {
      await approve({ data: { membershipId: mid } });
      toast.success("Approved — member is now active");
      qc.invalidateQueries({ queryKey: ["club-memberships", clubUuid] });
      qc.invalidateQueries({ queryKey: ["club", clubId] });
    } catch (e: any) {
      toast.error(e?.message ?? "Approval failed");
    }
  }

  async function doReject(mid: string) {
    try {
      await reject({ data: { membershipId: mid } });
      qc.invalidateQueries({ queryKey: ["club-memberships", clubUuid] });
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    }
  }

  return (
    <div className="min-h-screen bg-background pb-28">
      {/* PREMIUM HERO */}
      <header className="relative overflow-hidden border-b border-border">
        {club.banner_url ? (
          <div
            className="absolute inset-0 bg-cover bg-center opacity-30"
            style={{ backgroundImage: `url(${club.banner_url})` }}
            aria-hidden
          />
        ) : (
          <div
            className="absolute inset-0 bg-gradient-to-br from-emerald-core/20 via-background to-background"
            aria-hidden
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-background via-background/80 to-transparent"
          aria-hidden
        />
        <div className="relative px-5 pb-6 pt-4">
          <div className="mb-4 flex items-center justify-between">
            <BackButton fallbackTo={`/clubs/${clubId}`} label="Back to club" />
            <span className="rounded-full bg-gradient-to-r from-yellow-500 to-amber-600 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-onyx shadow-lg">
              <Crown className="mr-1 inline h-3 w-3" /> Owner console
            </span>
          </div>
          <div className="flex items-center gap-4">
            {club.logo_url ? (
              <img
                src={club.logo_url}
                alt={club.name ?? "Club logo"}
                className="h-16 w-16 rounded-2xl border border-border object-cover shadow-xl"
              />
            ) : (
              <div className="grid h-16 w-16 place-items-center rounded-2xl border border-border bg-emerald-core/20 font-display text-2xl font-bold text-emerald-glow shadow-xl">
                {(club.name ?? "C")[0]}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-2xl font-bold text-pearl">
                {club.name ?? "Club"}
              </h1>
              <p className="truncate text-[12px] text-mist">
                {club.sport?.name ? `${club.sport.name} · ` : ""}
                {club.city ?? club.region ?? "—"}
              </p>
              <div className="mt-2 flex items-center gap-3 text-[11px] text-mist">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3 w-3" /> {t("clubs.count.members", { count: memberCount })}
                </span>
                {pendingCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-bold text-amber-400">
                    {pendingCount} pending
                  </span>
                )}
              </div>
            </div>
          </div>

          {isFreeTier && (
            <Link
              to="/membership"
              search={{ returnTo: clubConsoleReturnTo(clubId) } as any}
              onClick={() =>
                track(
                  "club_console_upgrade_cta_click",
                  upgradeCtaAnalyticsPayload({ clubId, tier: tier ?? "unresolved" }),
                )
              }
              className="mt-5 flex items-center gap-3 rounded-2xl border border-gold/40 bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-amber-600/15 p-3 transition hover:border-gold/70"
              data-testid="club-console-upgrade-cta"
            >
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-yellow-400 to-amber-600 text-onyx shadow-lg">
                <DiamondIcon className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <p className="text-[13px] font-bold text-pearl">
                  Upgrade to Pro — keep more of every entry
                </p>
                <p className="text-[11px] text-mist">
                  Lower platform fee · priority placement · advanced earnings
                </p>
              </div>
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-gold">
                Upgrade →
              </span>
            </Link>
          )}
        </div>
      </header>

      <Tabs defaultValue="members" className="px-5 pt-5">
        <TabsList className="grid h-auto w-full grid-cols-4 gap-1 bg-card p-1">
          <TabsTrigger value="members" className="text-[11px] uppercase tracking-[0.18em]">
            Members
          </TabsTrigger>
          <TabsTrigger value="earnings" className="text-[11px] uppercase tracking-[0.18em]">
            Earnings
          </TabsTrigger>
          <TabsTrigger value="compete" className="text-[11px] uppercase tracking-[0.18em]">
            Create
          </TabsTrigger>
          <TabsTrigger value="settings" className="text-[11px] uppercase tracking-[0.18em]">
            Settings
          </TabsTrigger>
        </TabsList>

        {/* MEMBERS TAB (roster & roles + fee plans + paid memberships) */}
        <TabsContent value="members" className="mt-5 space-y-8">
          <p className="text-xs text-mist leading-relaxed">
            Manage your club roster, assign leadership roles, and configure membership fee tiers.
          </p>
          <section>
            <h2 className="mb-3 font-display text-base font-bold text-pearl">Roster &amp; roles</h2>
            {(detail.data?.members ?? []).length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
                No members yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {(detail.data?.members ?? []).map((mem: any) => (
                  <ClubMemberRow
                    key={mem.user_id}
                    m={mem}
                    canManage={isAdmin}
                    callerIsOwner={detailAuthority === "owner" || detailMeRole === "owner"}
                    isSelf={mem.user_id === user?.id}
                    pending={roleBusy}
                    onPromote={(userId) => roleMut.mutate({ userId, role: "admin" })}
                    onDemote={(userId) => roleMut.mutate({ userId, role: "member" })}
                    onTransferOwner={(userId) =>
                      setConfirmAction({
                        kind: "transfer",
                        userId,
                        name: mem.profiles?.display_name ?? "this member",
                      })
                    }
                    onRemove={(userId) =>
                      setConfirmAction({
                        kind: "remove",
                        userId,
                        name: mem.profiles?.display_name ?? "this member",
                      })
                    }
                  />
                ))}
              </ul>
            )}
            <p className="mt-2 text-[10px] uppercase tracking-[0.18em] text-mist">
              Vice-captains can manage the roster. Only the owner can transfer ownership.
            </p>
          </section>

          <section>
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

          <section>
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
                  <MembershipRow key={m.id} m={m} onApprove={doApprove} onReject={doReject} />
                ))}
              </ul>
            )}
          </section>
        </TabsContent>

        {/* EARNINGS TAB */}
        <TabsContent value="earnings" className="mt-5 space-y-4">
          <p className="text-xs text-mist leading-relaxed">
            Track membership revenue, active subscriptions, and platform payout distributions.
          </p>
          <EarningsTab />
        </TabsContent>

        {/* CREATE COMPETITION TAB */}
        <TabsContent value="compete" className="mt-5 space-y-3">
          <p className="text-xs text-mist leading-relaxed">
            Spin up tournaments, launch ongoing league seasons, and organize club competition.
          </p>
          <p className="text-[12px] text-mist">
            Spin up a tournament or league for <span className="text-pearl">{club.name}</span>.
            Members will see it on the club page.
          </p>
          <Link
            to="/tournaments/new"
            search={{ clubId } as any}
            className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition hover:border-emerald-core"
          >
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-emerald-core/30 to-emerald-core/10 text-emerald-glow">
              <Trophy className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <p className="font-display text-base font-bold text-pearl">New tournament</p>
              <p className="text-[12px] text-mist">
                Knockout, group-stage or round-robin — one-off events.
              </p>
            </div>
            <span className="text-mist group-hover:text-pearl">→</span>
          </Link>
          <Link
            to="/leagues/new"
            search={{ clubId } as any}
            className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition hover:border-emerald-core"
          >
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-amber-500/30 to-amber-500/10 text-amber-400">
              <ListOrdered className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <p className="font-display text-base font-bold text-pearl">New league</p>
              <p className="text-[12px] text-mist">
                Ongoing season with divisions, standings & honours board.
              </p>
            </div>
            <span className="text-mist group-hover:text-pearl">→</span>
          </Link>
        </TabsContent>

        {/* SETTINGS TAB */}
        <TabsContent value="settings" className="mt-5 space-y-3">
          <p className="text-xs text-mist leading-relaxed">
            Configure club admission rules, view profile identifiers, and manage ownership settings.
          </p>
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-mist">
              <Shield className="h-3 w-3" /> Club profile
            </div>
            <dl className="space-y-2 text-[13px]">
              <SettingRow label="Name" value={club.name} />
              <SettingRow label="Slug" value={club.slug} />
              <SettingRow label="Sport" value={club.sport?.name} />
              <SettingRow label="City" value={club.city ?? club.region} />
              <SettingRow label="Visibility" value={club.is_public ? "Public" : "Private"} />
            </dl>
            <Link
              to="/clubs/$clubId"
              params={{ clubId }}
              className="mt-4 inline-block text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
            >
              Edit on club page →
            </Link>
          </div>

          {/* Three doors, one column. clubs.join_policy drives joinClub, and a
              trigger keeps is_recruiting (the pill everywhere in the app) in
              step with it. */}
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-2 text-[11px] uppercase tracking-[0.22em] text-mist">
              Who can join
            </div>
            <div className="grid gap-1.5">
              {JOIN_POLICIES.map((value) => {
                const [label, blurb] = POLICY_COPY[value];
                const active = (club.join_policy ?? "open") === value;
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={setPolicy.isPending}
                    onClick={() => setPolicy.mutate(value)}
                    className={`rounded-xl border px-3 py-2.5 text-left disabled:opacity-50 ${
                      active
                        ? "border-emerald-glow/45 bg-emerald-glow/10"
                        : "border-border bg-transparent"
                    }`}
                  >
                    <span
                      className={`block text-[13px] font-medium ${active ? "text-emerald-glow" : "text-pearl"}`}
                    >
                      {label}
                    </span>
                    <span className="block text-[11px] text-mist">{blurb}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {(club.join_policy ?? "open") === "request" && (
            <ClubJoinRequests clubId={clubUuid ?? clubId} />
          )}

          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-2 text-[11px] uppercase tracking-[0.22em] text-mist">
              Notifications
            </div>
            <p className="text-[12px] text-mist">
              Join requests, payment due reminders, and approval decisions are sent automatically.
              Manage your personal preferences in{" "}
              <Link to="/settings" className="text-emerald-glow underline">
                account settings
              </Link>
              .
            </p>
          </div>

          {/* Danger zone — owner only. deleteClub is fail-closed server-side
              (owner_id match + exact-count guard + audit row); this surface
              adds the human confirmation so it cannot be tapped by accident. */}
          {isOwner && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-4">
              <div className="mb-2 text-[11px] uppercase tracking-[0.22em] text-red-300">
                Danger zone
              </div>
              {!deleteArmed ? (
                <>
                  <p className="text-[12px] text-mist">
                    Deleting removes this club, its roster, announcements and plans
                    permanently. This cannot be undone.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteArmed(true);
                      setDeleteName("");
                    }}
                    className="mt-3 inline-flex min-h-9 items-center rounded-xl border border-red-500/50 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-red-300 transition hover:bg-red-500/10"
                  >
                    Delete this club
                  </button>
                </>
              ) : (
                <>
                  <p id="delete-club-help" className="text-[12px] text-mist">
                    Type <span className="font-bold text-pearl">{club.name}</span> to
                    confirm. The club and everything in it will be permanently deleted.
                  </p>
                  <label
                    htmlFor="delete-club-confirm"
                    className="mt-3 block text-[10px] uppercase tracking-[0.22em] text-mist"
                  >
                    Club name
                  </label>
                  <input
                    id="delete-club-confirm"
                    type="text"
                    value={deleteName}
                    onChange={(e) => setDeleteName(e.target.value)}
                    autoComplete="off"
                    aria-describedby="delete-club-help"
                    placeholder={club.name ?? "Club name"}
                    className="mt-1 w-full rounded-xl border border-red-500/40 bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-red-400 focus:outline-none"
                  />
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={deleting || deleteName.trim() !== (club.name ?? "").trim()}
                      onClick={async () => {
                        if (!clubUuid) return;
                        setDeleting(true);
                        try {
                          await destroyClub({ data: { clubId: clubUuid } });
                          toast.success("Club deleted");
                          qc.invalidateQueries({ queryKey: ["my-clubs"] });
                          navigate({ to: "/clubs" });
                        } catch (e: any) {
                          toast.error(e?.message ?? "Could not delete this club");
                        } finally {
                          setDeleting(false);
                        }
                      }}
                      className="inline-flex min-h-9 flex-1 items-center justify-center rounded-xl bg-red-500 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-white transition hover:bg-red-500/90 disabled:opacity-40"
                    >
                      {deleting ? "Deleting…" : "Delete permanently"}
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => {
                        setDeleteArmed(false);
                        setDeleteName("");
                      }}
                      className="inline-flex min-h-9 items-center rounded-xl border border-border px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-mist transition hover:text-pearl disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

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
                    <span className="grid w-14 place-items-center text-[11px] text-mist">
                      {draft.currency}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={(draft.feeCents / 100).toString()}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          feeCents: Math.round((Number(e.target.value) || 0) * 100),
                        })
                      }
                      className="flex-1 bg-transparent px-3 py-2 text-sm text-pearl focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-[0.22em] text-mist">
                    Period
                  </label>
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

      <AlertDialog open={confirmAction !== null} onOpenChange={(o) => !o && setConfirmAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.kind === "transfer" ? "Transfer ownership?" : "Remove member?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction?.kind === "transfer"
                ? `${confirmAction?.name} will become the club owner and you will step down to vice-captain. This can only be undone by the new owner.`
                : `${confirmAction?.name} will be removed from the club and lose access to members-only sessions and chats.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={roleBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={roleBusy}
              onClick={(e) => {
                // Keep the dialog open until the mutation resolves; the
                // onSuccess handler closes it. Prevent Radix's auto-close so a
                // failed transfer/removal keeps the confirmation visible.
                e.preventDefault();
                if (!confirmAction) return;
                if (confirmAction.kind === "transfer") transferMut.mutate(confirmAction.userId);
                else removeMut.mutate(confirmAction.userId);
              }}
              className={
                confirmAction?.kind === "remove"
                  ? "bg-red-500 hover:bg-red-500/90 text-white"
                  : undefined
              }
            >
              {confirmAction?.kind === "transfer" ? "Transfer ownership" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** One line of copy per join policy, in the order JOIN_POLICIES declares. */
const POLICY_COPY: Record<ClubJoinPolicy, [string, string]> = {
  open: ["Anyone", "Instant join, straight from the club page."],
  request: ["By request", "You approve or decline each person."],
  closed: ["Nobody", "Closed to new members. The Recruiting pill goes out."],
};

function SettingRow({ label, value }: { label: string; value: any }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-[11px] uppercase tracking-[0.18em] text-mist">{label}</dt>
      <dd className="truncate text-pearl">{value ?? "—"}</dd>
    </div>
  );
}
