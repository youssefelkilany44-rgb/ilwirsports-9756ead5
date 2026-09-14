import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Drawer as DrawerPrimitive } from "vaul";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";
import { Banknote, CheckCircle2, Loader2, MessageSquare } from "lucide-react";
import { User as UserIcon, UserMinus, UserX } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { issueManualRefund } from "@/lib/host-ops.functions";
import { markParticipantAttended } from "@/lib/host-ops.functions";
import { markParticipantNoShow } from "@/lib/host-ops.functions";
import { removeParticipant } from "@/lib/host-ops.functions";

export type ParticipantActionKind = "attend" | "noshow" | "remove" | "refund" | "message" | "profile";

export interface ParticipantActionSheetProps {
  participant: {
    id: string;
    user_id: string;
    status: string;
    no_show?: boolean | null;
    profiles?: {
      display_name?: string | null;
      username?: string | null;
      avatar_url?: string | null;
      display_tier?: string | null;
    } | null;
  };
  sessionId: string;
  isHost: boolean;
  isFreeSession: boolean;
  paymentState: {
    label: string;
    tone: "emerald" | "gold" | "rose" | "neutral";
    status: string;
    method: string | null;
    plain: string;
  };
  attendanceChip: { label: string; cls: string };
  paymentChipClass: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
  onSuccess?: () => void;
}

const BTN = "min-h-[44px] w-full justify-start gap-3 px-4 text-left motion-reduce:transition-none";
export function ParticipantActionSheet(props: ParticipantActionSheetProps) {
  const p = props.participant;
  const sessionId = props.sessionId;
  const isHost = props.isHost;
  const isFreeSession = props.isFreeSession;
  const pay = props.paymentState;
  const attendanceChip = props.attendanceChip;
  const paymentChipClass = props.paymentChipClass;
  const open = props.open;
  const onOpenChange = props.onOpenChange;
  const triggerRef = props.triggerRef;
  const onSuccess = props.onSuccess;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<null | "attend" | "noshow" | "remove" | "refund">(null);
  const [note, setNote] = useState("");
  const [refundMode, setRefundMode] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  const [attendMode, setAttendMode] = useState(false);
  const [attendReason, setAttendReason] = useState("");
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const removeBtnRef = useRef<HTMLButtonElement | null>(null);
  const attendOverride = useServerFn(markParticipantAttended);
  const noShowOverride = useServerFn(markParticipantNoShow);
  const refundFn = useServerFn(issueManualRefund);
  const removeFn = useServerFn(removeParticipant);
  const name = p.profiles?.display_name ?? "Player";
  const tier = asDisplayTier((p.profiles as any)?.display_tier);
  const canRefund = !isFreeSession && pay.status === "approved";

  useEffect(() => {
    if (open) {
      setNote("");
      setRefundMode(false);
      setRefundReason("");
      setAttendMode(false);
      setAttendReason("");
      setConfirmRemoveOpen(false);
      setBusy(null);
    }
  }, [open, p.id]);

  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setConfirmRemoveOpen(false);
      requestAnimationFrame(() => {
        triggerRef?.current?.focus({ preventScroll: true });
      });
    }
  }
  function invalidate() {
    qc.invalidateQueries({ queryKey: ["host-dashboard", sessionId] });
    onSuccess?.();
  }
  async function handleAttend() {
    if (busy || !isHost) return;
    // D-04: a manual host override is NOT QR verification. Require an explicit,
    // auditable reason so it can never be a one-tap silent substitute for a
    // verified check-in.
    if (attendReason.trim().length < 3) {
      toast.error("Add a short reason (min 3 chars)");
      return;
    }
    setBusy("attend");
    try {
      const r: any = await attendOverride({
        data: { sessionId, userId: p.user_id, note: attendReason.trim() },
      });
      if (r?.alreadyAttended) {
        toast.info("Already recorded as attended");
      } else {
        // An audited host override is not QR verification.
        toast.info("Host override recorded for " + name, {
          description: "Marked attended without a QR scan — shown as Host-marked, not verified. Logged to the audit trail.",
        });
      }
      handleOpenChange(false);
      setAttendMode(false);
      setAttendReason("");
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to record override");
    } finally {
      setBusy(null);
    }
  }

  async function handleNoShow() {
    if (busy || !isHost) return;
    setBusy("noshow");
    try {
      await noShowOverride({
        data: { sessionId, userId: p.user_id, note: note.trim() || undefined },
      });
      toast.info("No-show recorded. Audit only. Participant status unchanged.");
      handleOpenChange(false);
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to mark no-show");
    } finally {
      setBusy(null);
    }
  }
  async function handleRefund() {
    if (busy || !isHost) return;
    if (refundReason.trim().length < 3) {
      toast.error("Add a short reason (min 3 chars)");
      return;
    }
    setBusy("refund");
    try {
      const r: any = await refundFn({
        data: {
          sessionId,
          userId: p.user_id,
          reason: refundReason.trim() || "Host initiated refund",
        },
      });
      if (r?.alreadyIssued) toast.info("Refund already recorded for this payment");
      else toast.success("Refund requested. Ledger marked refund_requested for " + name);
      handleOpenChange(false);
      setRefundMode(false);
      setRefundReason("");
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to log refund");
    } finally {
      setBusy(null);
    }
  }
  async function handleConfirmRemove() {
    if (busy || !isHost) return;
    setBusy("remove");
    try {
      const r: any = await removeFn({
        data: {
          session_id: sessionId,
          participant_id: p.id,
          note: note.trim() || undefined,
        },
      });
      toast.success(r?.promoted ? "Participant removed. waitlist promoted" : "Participant removed");
      setConfirmRemoveOpen(false);
      handleOpenChange(false);
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to remove");
    } finally {
      setBusy(null);
    }
  }
  function handleMessage() {
    handleOpenChange(false);
    navigate({ to: "/dm/$userId", params: { userId: p.user_id } });
  }
  function handleViewProfile() {
    handleOpenChange(false);
    if (p.profiles?.username) {
      navigate({ to: "/u/$handle", params: { handle: p.profiles.username } });
    } else {
      toast.info("Profile unavailable");
    }
  }

  return (
    <>
      <DrawerPrimitive.Root open={open} onOpenChange={handleOpenChange}>
        <DrawerPrimitive.Portal>
          <DrawerPrimitive.Overlay className="fixed inset-0 z-[50] bg-black/80 motion-reduce:transition-none" />
          <DrawerPrimitive.Content
            className={cn(
              "fixed inset-x-0 bottom-0 z-[50] mx-auto flex h-auto max-h-[85dvh] w-full max-w-md",
              "flex-col overflow-y-auto rounded-t-[10px] border bg-background",
              "pb-[max(1rem,env(safe-area-inset-bottom))] motion-reduce:transition-none"
            )}
          >
            <div className="mx-auto mt-4 h-2 w-[100px] shrink-0 rounded-full bg-muted" />
            <div className="grid gap-1.5 p-4 text-left">
              <DrawerPrimitive.Title className="flex items-center gap-3 text-lg font-semibold leading-none tracking-tight">
                <AvatarTier
                  userId={p.user_id}
                  avatarUrl={p.profiles?.avatar_url ?? null}
                  displayName={p.profiles?.display_name ?? null}
                  tier={tier}
                  size={32}
                  noOpen
                />
                <span className="block truncate">{name}</span>
              </DrawerPrimitive.Title>
              <DrawerPrimitive.Description className="text-sm text-muted-foreground">
                Participant actions for {name}
              </DrawerPrimitive.Description>
            </div>
            <div className="flex flex-col gap-2 p-4 pt-0">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={280}
                placeholder="Optional note"
                className="w-full rounded-xl border border-border bg-black/40 px-3 py-2 text-[12px] text-pearl placeholder:text-mist focus:outline-none"
              />
              <button type="button" onClick={handleMessage} className={"flex items-center rounded-xl border border-border bg-card py-3 text-sm text-pearl " + BTN}>
                <MessageSquare className="h-4 w-4 text-emerald-glow" /> Message
              </button>
              {attendMode ? (
                <div className="rounded-xl border border-emerald-core/40 bg-emerald-core/5 p-3">
                  <p className="mb-2 text-[11px] leading-snug text-mist">
                    Host override — use only when QR check-in failed. This bypasses QR
                    verification, credits the player as attended (including attendance XP),
                    and is recorded in the audit log.
                  </p>
                  {/* D-04: the "including attendance XP" clause is a disclosure of current
                      backend behaviour, not a product guarantee. If the XP trigger stops
                      rewarding overrides (see docs/ai/D04_ATTENDANCE_INTEGRITY_ESCALATION.md,
                      Option A), this sentence MUST be updated in the same change. */}
                  <input
                    value={attendReason}
                    onChange={(e) => setAttendReason(e.target.value)}
                    maxLength={280}
                    placeholder="Reason for override (required)"
                    aria-label="Reason for host override (required)"
                    aria-required="true"
                    data-testid={"attend-reason-" + p.user_id}
                    className="w-full min-h-[44px] rounded-lg border border-border bg-black/40 px-3 py-2 text-[12px] text-pearl placeholder:text-mist focus:outline-none"
                  />
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={handleAttend} disabled={busy !== null || p.status === "attended"} data-testid={"attend-confirm-" + p.user_id} className="min-h-[44px] flex-1 rounded-lg border border-emerald-core/40 bg-emerald-core/10 px-3 py-2 text-xs font-bold uppercase text-emerald-glow disabled:opacity-50 motion-reduce:transition-none">
                      {busy === "attend" ? "Recording..." : "Confirm override"}
                    </button>
                    <button type="button" onClick={() => { setAttendMode(false); setAttendReason(""); }} disabled={busy !== null} className="min-h-[44px] rounded-lg border border-border px-3 py-2 text-xs text-mist disabled:opacity-50 motion-reduce:transition-none">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setAttendMode(true)} disabled={busy !== null || p.status === "attended" || !isHost} data-testid={"attend-cta-" + p.user_id} className={"flex items-center rounded-xl border border-emerald-core/40 bg-emerald-core/10 py-3 text-sm text-emerald-glow disabled:opacity-50 " + BTN}>
                  <CheckCircle2 className="h-4 w-4" /> Record attended (host override)
                </button>
              )}
              <button type="button" onClick={handleNoShow} disabled={busy !== null || p.status === "attended" || p.no_show || !isHost} className={"flex items-center rounded-xl border border-rose-500/40 bg-rose-500/10 py-3 text-sm text-rose-300 disabled:opacity-50 " + BTN}>
                <UserX className="h-4 w-4" /> {busy === "noshow" ? "Saving..." : "Mark no-show"}
              </button>
              <button ref={removeBtnRef} type="button" onClick={() => setConfirmRemoveOpen(true)} disabled={busy !== null || p.status === "kicked" || !isHost} className={"flex items-center rounded-xl border border-rose-500/40 bg-rose-500/10 py-3 text-sm text-rose-300 disabled:opacity-50 " + BTN}>
                <UserMinus className="h-4 w-4" /> {busy === "remove" ? "Removing..." : "Remove from session"}
              </button>

              {canRefund ? (
                refundMode ? (
                  <div className="rounded-xl border border-gold/40 bg-gold/5 p-3">
                    <input
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      maxLength={500}
                      placeholder="Reason for refund (required)"
                      data-testid={"refund-reason-" + p.user_id}
                      className="w-full rounded-lg border border-border bg-black/40 px-3 py-2 text-[12px] text-pearl placeholder:text-mist focus:outline-none"
                    />
                    <div className="mt-2 flex gap-2">
                      <button type="button" onClick={handleRefund} disabled={busy !== null} className="min-h-[44px] flex-1 rounded-lg bg-gold px-3 py-2 text-xs font-bold uppercase text-onyx disabled:opacity-50 motion-reduce:transition-none">
                        {busy === "refund" ? "Logging..." : "Confirm refund"}
                      </button>
                      <button type="button" onClick={() => { setRefundMode(false); setRefundReason(""); }} disabled={busy !== null} className="min-h-[44px] rounded-lg border border-border px-3 py-2 text-xs text-mist disabled:opacity-50 motion-reduce:transition-none">
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setRefundMode(true)} disabled={busy !== null || !isHost} data-testid={"refund-cta-" + p.user_id} className={"flex items-center rounded-xl border border-gold/40 bg-gold/10 py-3 text-sm text-gold disabled:opacity-50 " + BTN}>
                    <Banknote className="h-4 w-4" /> Log manual refund
                  </button>
                )
              ) : null}
              <button type="button" onClick={handleViewProfile} className={"flex items-center rounded-xl border border-border bg-card py-3 text-sm text-pearl " + BTN}>
                <UserIcon className="h-4 w-4 text-mist" /> View profile
              </button>
            </div>
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Portal>
      </DrawerPrimitive.Root>
      <AlertDialogPrimitive.Root
        open={confirmRemoveOpen}
        onOpenChange={(next) => {
          setConfirmRemoveOpen(next);
          if (!next) requestAnimationFrame(() => removeBtnRef.current?.focus({ preventScroll: true }));
        }}
      >
        <AlertDialogPrimitive.Portal>
          <AlertDialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/80 motion-reduce:transition-none" />
          <AlertDialogPrimitive.Content
            className={cn(
              "fixed left-[50%] top-[50%] z-[70] grid w-full max-w-md translate-x-[-50%] translate-y-[-50%] gap-4 border",
              "bg-background p-6 shadow-lg sm:rounded-lg motion-reduce:transition-none"
            )}
          >
            <div className="flex flex-col space-y-2 text-left">
              <AlertDialogPrimitive.Title className="text-lg font-semibold">
                Remove {name}?
              </AlertDialogPrimitive.Title>
              <AlertDialogPrimitive.Description className="text-sm text-muted-foreground">
                Audited removal. Waitlist promotes if a seat frees.
              </AlertDialogPrimitive.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialogPrimitive.Cancel className="inline-flex min-h-[44px] items-center justify-center rounded-md border px-4 py-2 text-sm motion-reduce:transition-none">
                Keep player
              </AlertDialogPrimitive.Cancel>
              <AlertDialogPrimitive.Action
                onClick={(e) => { e.preventDefault(); void handleConfirmRemove(); }}
                disabled={busy !== null}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 motion-reduce:transition-none"
              >
                {busy === "remove" ? "Removing..." : "Remove participant"}
              </AlertDialogPrimitive.Action>
            </div>
          </AlertDialogPrimitive.Content>
        </AlertDialogPrimitive.Portal>
      </AlertDialogPrimitive.Root>
    </>
  );
}

void React;

