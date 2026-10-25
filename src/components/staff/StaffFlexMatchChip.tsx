import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffChip } from "@/components/staff/StaffChip";
import { StaffFlexRescheduleAction } from "@/components/staff/StaffFlexRescheduleAction";
import { forceConfirmFlexMatch, voidFlexMatch } from "@/lib/staff-surfaces.functions";
import { useI18n } from "@/lib/i18n";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/**
 * Server authorities throw machine codes ("result_winner_missing", or
 * "result_not_resolvable: this result is already void"). Staff saw those raw
 * in the toast. Map the known codes to plain language; anything unrecognised
 * falls back to the localised generic failure, never a raw code.
 */
const FRIENDLY_ERRORS: Record<string, string> = {
  result_winner_missing: "No winner was reported for this match yet, so there is nothing to confirm.",
  result_not_found: "No result has been reported for this match yet.",
  result_not_resolvable: "This result is already final and can't be changed here.",
  match_not_found: "This match no longer exists.",
  not_authorized: "You don't have permission to do that.",
  MATCH_VOID_REVERSE_FAILED: "The match was voided, but standings could not be recomputed. Try again or contact support.",
  "Match not found": "This match no longer exists.",
};

export function friendlyStaffMatchError(message: string | null | undefined, fallback: string): string {
  const raw = String(message ?? "").trim();
  if (!raw) return fallback;
  const code = raw.split(":")[0]!.trim();
  if (FRIENDLY_ERRORS[code]) return FRIENDLY_ERRORS[code]!;
  if (FRIENDLY_ERRORS[raw]) return FRIENDLY_ERRORS[raw]!;
  // A bare snake_case / SCREAMING code we don't know is still not for humans.
  if (/^[A-Za-z]+(_[A-Za-z0-9]+)+$/.test(code)) return fallback;
  return raw;
}

function Inner({
  matchId,
  status,
  currentScheduledAt,
  onDone,
}: {
  matchId: string;
  status: string;
  currentScheduledAt: string | null;
  onDone?: () => void;
}) {
  const { t } = useI18n();
  const callForce = useServerFn(forceConfirmFlexMatch);
  const callVoid = useServerFn(voidFlexMatch);
  const [openForce, setOpenForce] = useState(false);
  const [openVoid, setOpenVoid] = useState(false);
  const [reason, setReason] = useState("");

  const forceMut = useMutation({
    mutationFn: () => callForce({ data: { matchId, reason: reason || "Staff override" } }),
    onSuccess: () => {
      toast.success(t("league.staff.forceConfirmed"));
      setOpenForce(false);
      setReason("");
    },
    onError: (e: any) => toast.error(friendlyStaffMatchError(e?.message, t("league.staff.failed"))),
  });

  const voidMut = useMutation({
    mutationFn: () => callVoid({ data: { matchId, reason } }),
    onSuccess: () => {
      toast.success(t("league.staff.voided"));
      setOpenVoid(false);
      setReason("");
    },
    onError: (e: any) => toast.error(friendlyStaffMatchError(e?.message, t("league.staff.failed"))),
  });

  return (
    <StaffChip
      label={t("league.staff.chip")}
      auditTarget={{ table: "flex_matches", id: matchId }}
      actions={
        <>
          <StaffFlexRescheduleAction
            matchId={matchId}
            status={status}
            currentScheduledAt={currentScheduledAt}
            onDone={onDone}
          />
          <Dialog open={openForce} onOpenChange={setOpenForce}>
            <DialogTrigger asChild>
              <button className="rounded-md border border-gold/40 bg-gold/10 px-2.5 py-1 text-[11px] font-medium text-gold hover:bg-gold/20">
                {t("league.staff.forceConfirm")}
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t("league.staff.forceConfirmTitle")}</DialogTitle>
              </DialogHeader>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("league.staff.reasonPlaceholder")}
                rows={3}
                className="w-full rounded-md border border-border bg-card/40 p-2 text-sm text-pearl"
              />
              <DialogFooter>
                <button
                  disabled={forceMut.isPending}
                  onClick={() => forceMut.mutate()}
                  className="rounded-md bg-gold/80 px-3 py-1.5 text-[12px] font-semibold text-onyx disabled:opacity-50"
                >
                  {t("league.staff.confirm")}
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={openVoid} onOpenChange={setOpenVoid}>
            <DialogTrigger asChild>
              <button className="rounded-md border border-red-400/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-500/20">
                {t("league.staff.voidMatch")}
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t("league.staff.voidTitle")}</DialogTitle>
              </DialogHeader>
              <p className="text-xs text-mist">{t("league.staff.voidBody")}</p>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("league.staff.voidReasonPlaceholder")}
                rows={3}
                className="w-full rounded-md border border-border bg-card/40 p-2 text-sm text-pearl"
              />
              <DialogFooter>
                <button
                  disabled={reason.trim().length < 3 || voidMut.isPending}
                  onClick={() => voidMut.mutate()}
                  className="rounded-md bg-red-500/80 px-3 py-1.5 text-[12px] font-semibold text-pearl disabled:opacity-50"
                >
                  {t("league.staff.voidAction")}
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      }
    />
  );
}

export function StaffFlexMatchChip({
  matchId,
  status,
  currentScheduledAt,
  onDone,
}: {
  matchId: string;
  status: string;
  currentScheduledAt: string | null;
  onDone?: () => void;
}) {
  return (
    <StaffOnly>
      <div className="px-4 pt-3">
        <Inner
          matchId={matchId}
          status={status}
          currentScheduledAt={currentScheduledAt}
          onDone={onDone}
        />
      </div>
    </StaffOnly>
  );
}
