import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { rescheduleFlexMatch } from "@/lib/flex-leagues.functions";

function initialLocalTime(currentScheduledAt: string | null): string {
  const scheduled = currentScheduledAt ? new Date(currentScheduledAt) : null;
  const base =
    scheduled && Number.isFinite(scheduled.getTime()) && scheduled.getTime() > Date.now()
      ? scheduled
      : new Date(Date.now() + 24 * 60 * 60 * 1000);
  base.setSeconds(0, 0);
  return new Date(base.getTime() - base.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function StaffFlexRescheduleAction({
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
  const callReschedule = useServerFn(rescheduleFlexMatch);
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setWhen(initialLocalTime(currentScheduledAt));
  }, [currentScheduledAt, open]);

  if (status !== "proposed" && status !== "accepted") return null;

  const submit = async () => {
    const scheduledAtMs = new Date(when).getTime();
    if (!Number.isFinite(scheduledAtMs) || scheduledAtMs <= Date.now()) {
      toast.error(t("league.staff.rescheduleFuture"));
      return;
    }

    setBusy(true);
    try {
      const result = await callReschedule({
        data: { match_id: matchId, scheduled_at: new Date(scheduledAtMs).toISOString() },
      });
      if ((result as any)?.applied) {
        toast.success(t("league.staff.rescheduleApplied"));
      } else {
        toast.success(t("league.staff.rescheduleProposed"), {
          description: t("league.staff.reschedulePending"),
        });
      }
      setOpen(false);
      onDone?.();
    } catch {
      toast.error(t("league.staff.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          data-testid="staff-flex-reschedule-open"
          className="inline-flex min-h-11 items-center justify-center rounded-md border border-gold/40 bg-gold/10 px-3 text-xs font-semibold text-gold hover:bg-gold/20"
        >
          {t("league.staff.reschedule")}
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md bg-onyx">
        <DialogHeader>
          <DialogTitle className="font-display font-bold text-pearl">
            {t("league.staff.rescheduleTitle")}
          </DialogTitle>
          <DialogDescription className="text-sm text-mist">
            {t("league.staff.rescheduleBody")}
          </DialogDescription>
        </DialogHeader>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-mist">
            {t("league.staff.rescheduleTime")}
          </span>
          <input
            type="datetime-local"
            value={when}
            onChange={(event) => setWhen(event.target.value)}
            required
            data-testid="staff-flex-reschedule-time"
            className="min-h-11 w-full rounded-xl border border-border bg-card/40 px-3 text-sm text-pearl"
          />
        </label>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold text-pearl"
          >
            {t("league.staff.rescheduleCancel")}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || !when}
            data-testid="staff-flex-reschedule-submit"
            className="min-h-11 rounded-xl bg-gradient-emerald px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="mx-auto size-4 animate-spin" />
            ) : (
              t("league.staff.rescheduleSubmit")
            )}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
