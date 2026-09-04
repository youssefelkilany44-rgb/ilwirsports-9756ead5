import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Ban, UserMinus } from "lucide-react";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffChip, StaffChipMetaRow } from "@/components/staff/StaffChip";
import { VerifiedTick } from "@/components/identity/VerifiedTick";
import { useStaffPermissions } from "@/hooks/use-staff-permissions";
import {
  getStaffSessionDetail,
  cancelStaffSession,
  kickStaffSessionParticipant,
} from "@/lib/staff-surfaces.functions";

function formatMoney(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "MYR",
      minimumFractionDigits: 0,
    }).format((cents ?? 0) / 100);
  } catch {
    return `${(cents / 100).toFixed(0)} ${currency}`;
  }
}

export function StaffSessionChip({ sessionId }: { sessionId: string }) {
  return (
    <StaffOnly>
      <StaffSessionChipInner sessionId={sessionId} />
    </StaffOnly>
  );
}

function StaffSessionChipInner({ sessionId }: { sessionId: string }) {
  const fetchDetail = useServerFn(getStaffSessionDetail);
  const cancelFn = useServerFn(cancelStaffSession);
  const kickFn = useServerFn(kickStaffSessionParticipant);
  const qc = useQueryClient();
  const perms = useStaffPermissions();

  const { data } = useQuery({
    queryKey: ["staff-session", sessionId],
    queryFn: () => fetchDetail({ data: { sessionId } }),
    staleTime: 30_000,
    retry: false,
  });

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [reason, setReason] = useState("");

  const cancelMut = useMutation({
    mutationFn: (r: string) => cancelFn({ data: { sessionId, reason: r } }),
    onSuccess: () => {
      toast.success("Session cancelled. Joiners notified.");
      qc.invalidateQueries({ queryKey: ["staff-session", sessionId] });
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      setConfirmCancel(false);
      setReason("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Cancel failed"),
  });

  const kickMut = useMutation({
    mutationFn: (vars: { participantId: string }) =>
      kickFn({
        data: { sessionId, participantId: vars.participantId, reason: "staff removal" },
      }),
    onSuccess: () => {
      toast.success("Participant removed");
      qc.invalidateQueries({ queryKey: ["staff-session", sessionId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Remove failed"),
  });

  if (!data) return null;

  const fee = (data.session as any)?.fee_cents ?? 0;

  return (
    <StaffChip
      label="STAFF · SESSION"
      auditTarget={{ table: "sessions", id: sessionId }}
      viewInAdminHref={`/admin/audit?target_table=sessions&target_id=${sessionId}`}
      meta={
        <>
          <StaffChipMetaRow
            k="Host"
            v={
              <span className="inline-flex items-center gap-1">
                {data.host?.display_name ?? data.host?.username ?? "—"}
                {(data.host as any)?.is_verified ? <VerifiedTick size="xs" /> : null}
                <span className="ml-2 text-mist">({data.hostTier ?? "Unavailable"})</span>
              </span>
            }
          />
          <StaffChipMetaRow
            k="Joiners"
            v={`${data.joinerCount}${data.capacity ? ` / ${data.capacity}` : ""}`}
          />
          {fee > 0 && (
            <StaffChipMetaRow k="Revenue" v={formatMoney(data.revenueCents, data.currency)} />
          )}
          <StaffChipMetaRow k="Status" v={(data.session as any)?.status ?? "—"} />
        </>
      }
      actions={
        <>
          {!confirmCancel ? (
            <button
              type="button"
              disabled={!perms.canCancelSession}
              onClick={() => setConfirmCancel(true)}
              title={perms.reasonFor("canCancelSession") ?? "Cancel session and notify joiners"}
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Ban className="h-3 w-3" /> Cancel session
            </button>
          ) : (
            <div className="flex w-full flex-wrap items-center gap-2">
              <div className="w-full text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded px-2 py-1">
                Preview impact: {data.joinerCount} participant{data.joinerCount === 1 ? "" : "s"}{" "}
                will be notified of cancellation.
              </div>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (required)"
                className="min-w-0 flex-1 rounded-md border border-gold/30 bg-black/40 px-2 py-1 text-[12px] text-pearl placeholder:text-mist"
              />
              <button
                type="button"
                disabled={cancelMut.isPending || reason.trim().length < 3}
                onClick={() => cancelMut.mutate(reason.trim())}
                className="rounded-md border border-rose-400/50 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 disabled:opacity-40"
              >
                {cancelMut.isPending ? "Cancelling…" : "Confirm"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmCancel(false);
                  setReason("");
                }}
                className="rounded-md border border-gold/20 px-2.5 py-1 text-[11px] text-mist"
              >
                Back
              </button>
            </div>
          )}
        </>
      }
    >
      {data.roster.length > 0 && (
        <div className="mt-2 border-t border-gold/15 pt-2">
          <div className="mb-1 text-[10px] uppercase tracking-wider text-mist">
            Roster ({data.roster.length})
          </div>
          <ul className="grid gap-1">
            {data.roster.map((r) => (
              <li
                key={r.participantId}
                className="flex items-center justify-between gap-2 text-[11px] text-pearl"
              >
                <span className="truncate">
                  {r.displayName}
                  {(r as any).isVerified ? (
                    <VerifiedTick size="xs" className="ml-0.5 inline-block align-[-2px]" />
                  ) : null}
                  {r.username && <span className="ml-1 text-mist">@{r.username}</span>}
                </span>
                <button
                  type="button"
                  disabled={!perms.canDeleteContent || kickMut.isPending}
                  onClick={() => kickMut.mutate({ participantId: r.participantId })}
                  title={perms.reasonFor("canDeleteContent") ?? "Force-remove participant"}
                  className="inline-flex items-center gap-1 rounded border border-rose-400/30 bg-rose-500/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-rose-200/90 transition hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <UserMinus className="h-2.5 w-2.5" /> Kick
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </StaffChip>
  );
}
