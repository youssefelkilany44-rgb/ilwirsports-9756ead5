import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffPlayerCompetitionActions } from "@/components/staff/StaffPlayerCompetitionActions";
import { StaffChip, StaffChipMetaRow } from "@/components/staff/StaffChip";
import { getStaffUserDetail } from "@/lib/staff-surfaces.functions";
import { suspendUser, setUserSuspension } from "@/lib/admin.functions";
import { adminGrantTimedMembership } from "@/lib/membership-admin.functions";
import { setProfileVerified } from "@/lib/organizer.functions";
import { VerifiedTick } from "@/components/identity/VerifiedTick";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function fmt(iso?: string | null) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

export function StaffUserChip({ userId, handle }: { userId: string; handle?: string }) {
  const qc = useQueryClient();
  const fetchDetail = useServerFn(getStaffUserDetail);
  const callSuspend = useServerFn(suspendUser);
  const callUnsuspend = useServerFn(setUserSuspension);
  const callTier = useServerFn(adminGrantTimedMembership);
  const callSetVerified = useServerFn(setProfileVerified);

  const { data, isLoading } = useQuery({
    queryKey: ["staff-user-detail", userId],
    queryFn: () => fetchDetail({ data: { userId } }),
    staleTime: 30_000,
    retry: false,
  });

  const [suspendOpen, setSuspendOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [tierOpen, setTierOpen] = useState(false);
  const [tier, setTier] = useState<"plus" | "pro" | "elite">("plus");
  const [grantPeriod, setGrantPeriod] = useState("1_months");
  const [grantKind, setGrantKind] = useState<"gift" | "trial">("gift");

  const suspendMut = useMutation({
    mutationFn: async () =>
      data?.suspended
        ? callUnsuspend({ data: { userId, action: "lift" } as any })
        : callSuspend({ data: { user_id: userId, reason } as any }),
    onSuccess: () => {
      toast.success(data?.suspended ? "User unsuspended" : "User suspended");
      setSuspendOpen(false);
      setReason("");
      qc.invalidateQueries({ queryKey: ["staff-user-detail", userId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const tierMut = useMutation({
    mutationFn: () => {
      const [quantityText, unit] = grantKind === "trial" ? ["7", "days"] : grantPeriod.split("_");
      const quantity = Number(quantityText);
      return callTier({ data: {
        user_id: userId, tier, kind: grantKind,
        unit: unit === "months" ? "months" : "days",
        quantity, request_id: window.crypto.randomUUID(),
      } });
    },
    onSuccess: (result) => {
      toast.success(`Non-renewing ${tier} ends ${fmt(result.expires_at)}`);
      setTierOpen(false);
      qc.invalidateQueries({ queryKey: ["staff-user-detail", userId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const verifyMut = useMutation({
    mutationFn: () =>
      callSetVerified({
        data: { userId, verified: !data?.isVerified, reason: "staff_lens_toggle" },
      }),
    onSuccess: (r: any) => {
      toast.success(r?.isVerified ? "Verified ✓" : "Verification removed");
      qc.invalidateQueries({ queryKey: ["staff-user-detail", userId] });
      qc.invalidateQueries({ queryKey: ["player-quick-profile", userId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  if (isLoading || !data) return null;

  return (
    <StaffChip
      label={`STAFF · ${handle ?? "user"}`}
      viewInAdminHref={`/admin/users?focus=${userId}`}
      auditTarget={{ table: "profiles", id: userId }}
      meta={
        <>
          <StaffChipMetaRow k="Email" v={data.email ?? "—"} />
          <StaffChipMetaRow k="Signed up" v={fmt(data.signedUpAt)} />
          <StaffChipMetaRow k="Last login" v={fmt(data.lastSignInAt)} />
          <StaffChipMetaRow
            k="Tier"
            v={`${data.tier ?? "Unavailable"}${data.tierExpiresAt ? ` · until ${fmt(data.tierExpiresAt)}` : ""}`}
          />
          <StaffChipMetaRow
            k="Verified"
            v={
              data.isVerified ? (
                <span className="inline-flex items-center gap-1 text-pearl">
                  <VerifiedTick size="xs" /> yes
                </span>
              ) : (
                <span className="text-mist">no</span>
              )
            }
          />
          {data.canOrganize && (
            <StaffChipMetaRow k="Organizer" v={<span className="text-gold">yes</span>} />
          )}
          {data.suspended && (
            <StaffChipMetaRow k="Status" v={<span className="text-red-400">Suspended</span>} />
          )}
        </>
      }
      actions={
        <>
          <button
            disabled={verifyMut.isPending}
            onClick={() => verifyMut.mutate()}
            className="inline-flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
          >
            <VerifiedTick size="xs" /> {data.isVerified ? "Remove tick" : "Toggle blue tick"}
          </button>
          <Dialog open={suspendOpen} onOpenChange={setSuspendOpen}>
            <DialogTrigger asChild>
              <button className="rounded-md border border-red-400/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-500/20">
                {data.suspended ? "Unsuspend" : "Suspend"}
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{data.suspended ? "Unsuspend user" : "Suspend user"}</DialogTitle>
                <DialogDescription>This will be logged in /admin/audit.</DialogDescription>
              </DialogHeader>
              {!data.suspended && (
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason (required)"
                  className="w-full rounded-md border border-border bg-card/40 p-2 text-sm text-pearl"
                  rows={3}
                />
              )}
              <DialogFooter>
                <button
                  disabled={(!data.suspended && reason.trim().length < 3) || suspendMut.isPending}
                  onClick={() => suspendMut.mutate()}
                  className="rounded-md bg-gold/80 px-3 py-1.5 text-[12px] font-semibold text-onyx disabled:opacity-50"
                >
                  Confirm
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={tierOpen} onOpenChange={setTierOpen}>
            <DialogTrigger asChild>
              <button className="rounded-md border border-gold/40 bg-gold/10 px-2.5 py-1 text-[11px] font-medium text-gold hover:bg-gold/20">
                Grant tier / trial
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Grant membership or trial</DialogTitle>
                <DialogDescription>
                  Currently: <strong>{data.tier ?? "Unavailable"}</strong>. No HitPay charge is created. Active provider subscriptions must be cancelled separately before granting.
                </DialogDescription>
              </DialogHeader>
              <Select value={tier} onValueChange={(v) => setTier(v as any)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="plus">ILWIR+</SelectItem>
                  <SelectItem value="pro">Pro</SelectItem>
                  <SelectItem value="elite">Elite</SelectItem>
                </SelectContent>
              </Select>
              <label className="flex flex-col gap-1 text-xs text-mist">
                Grant type
                <Select value={grantKind} onValueChange={(v) => setGrantKind(v as "gift" | "trial")}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gift">Non-renewing gift</SelectItem>
                    <SelectItem value="trial">7-day trial</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              {grantKind === "gift" && (
                <label className="flex flex-col gap-1 text-xs text-mist">
                  Duration
                  <Select value={grantPeriod} onValueChange={setGrantPeriod}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="7_days">7 days</SelectItem>
                      <SelectItem value="14_days">14 days</SelectItem>
                      <SelectItem value="30_days">30 days</SelectItem>
                      <SelectItem value="1_months">1 month</SelectItem>
                      <SelectItem value="3_months">1 quarter</SelectItem>
                      <SelectItem value="6_months">6 months</SelectItem>
                      <SelectItem value="12_months">1 year</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
              )}
              <DialogFooter>
                <button
                  disabled={tierMut.isPending}
                  onClick={() => tierMut.mutate()}
                  className="rounded-md bg-gold/80 px-3 py-1.5 text-[12px] font-semibold text-onyx disabled:opacity-50"
                >
                  Apply
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      }
    />
  );
}

export function StaffUserChipWrapper(props: { userId: string; handle?: string }) {
  return (
    <StaffOnly>
      <div className="px-4 pt-3">
        <StaffUserChip {...props} />
        <StaffPlayerCompetitionActions userId={props.userId} />
      </div>
    </StaffOnly>
  );
}
