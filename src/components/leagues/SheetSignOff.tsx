/**
 * Two-sided sign-off on a score sheet.
 *
 * A Flex result has been two-sided since it shipped. A Team League fixture had
 * one side — whatever the organizer typed. Here the organizer submits, and the
 * sheet is only confirmed once BOTH captains have signed it: a fixture has two
 * teams and one signature is not agreement. Either captain can object instead,
 * and the objection goes to the organizer.
 */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, PenLine, RotateCcw, Send, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import {
  confirmMatchSheet,
  disputeMatchSheet,
  reopenMatchSheet,
  submitMatchSheet,
} from "@/lib/league-sheet-confirm.functions";
import { pendingSideFor, sheetProgress, type LeagueSheetStatus } from "@/lib/league-sheet";

const TONE: Record<LeagueSheetStatus, string> = {
  draft: "border-border bg-card/40 text-mist",
  pending_confirm: "border-gold/40 bg-gold/10 text-gold",
  confirmed: "border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow",
  disputed: "border-destructive/40 bg-destructive/10 text-destructive",
};

export function SheetSignOff({
  fixtureId,
  status,
  homeConfirmedAt,
  awayConfirmedAt,
  disputeNote,
  homeCaptainId,
  awayCaptainId,
  homeName,
  awayName,
  myUserId,
  canOrganize,
  onChanged,
}: {
  fixtureId: string;
  status: LeagueSheetStatus;
  homeConfirmedAt: string | null;
  awayConfirmedAt: string | null;
  disputeNote?: string | null;
  homeCaptainId?: string | null;
  awayCaptainId?: string | null;
  homeName: string;
  awayName: string;
  myUserId?: string | null;
  canOrganize: boolean;
  onChanged?: () => void;
}) {
  const qc = useQueryClient();
  const submitFn = useServerFn(submitMatchSheet);
  const reopenFn = useServerFn(reopenMatchSheet);
  const confirmFn = useServerFn(confirmMatchSheet);
  const disputeFn = useServerFn(disputeMatchSheet);
  const [note, setNote] = useState("");
  const [objecting, setObjecting] = useState(false);

  const progress = sheetProgress({ status, homeConfirmedAt, awayConfirmedAt });
  const mySide = pendingSideFor({
    status,
    userId: myUserId,
    homeCaptainId,
    awayCaptainId,
    homeConfirmedAt,
    awayConfirmedAt,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["league-events", fixtureId] });
    qc.invalidateQueries({ queryKey: ["league-fixtures"] });
    qc.invalidateQueries({ queryKey: ["league-team-fixtures"] });
    onChanged?.();
  };

  const submit = useMutation({
    mutationFn: () => submitFn({ data: { fixture_id: fixtureId } }),
    onSuccess: () => {
      refresh();
      toast.success("Sent to both captains to sign");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not submit the sheet"),
  });

  const reopen = useMutation({
    mutationFn: () => reopenFn({ data: { fixture_id: fixtureId } }),
    onSuccess: () => {
      refresh();
      toast.success("Sheet reopened — signatures cleared");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not reopen the sheet"),
  });

  const confirm = useMutation({
    mutationFn: () => confirmFn({ data: { fixture_id: fixtureId } }),
    onSuccess: (r: any) => {
      refresh();
      toast.success(
        r?.sheetStatus === "confirmed" ? "Signed — the sheet is final" : "Signed. One to go.",
      );
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not sign the sheet"),
  });

  const dispute = useMutation({
    mutationFn: () => disputeFn({ data: { fixture_id: fixtureId, note: note.trim() } }),
    onSuccess: () => {
      setObjecting(false);
      setNote("");
      refresh();
      toast.success("Objection sent to the organizer");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not send the objection"),
  });

  return (
    <div className={`rounded-2xl border px-4 py-3 ${TONE[status]}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em]">
          {progress.label}
        </span>
        <span className="font-mono text-[10px] tabular-nums opacity-80">
          {progress.signed}/2 signed
        </span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {(
          [
            [homeName, homeConfirmedAt],
            [awayName, awayConfirmedAt],
          ] as const
        ).map(([name, at], i) => (
          <div
            key={i}
            className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-background/30 px-2.5 py-1.5"
          >
            {at ? (
              <Check className="size-3.5 shrink-0 text-emerald-glow" />
            ) : (
              <PenLine className="size-3.5 shrink-0 text-mist" />
            )}
            <span className="min-w-0 truncate text-[12px] text-pearl">{name}</span>
          </div>
        ))}
      </div>

      {status === "disputed" && disputeNote && (
        <p className="mt-2 flex items-start gap-1.5 text-[12px]">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
          <span className="text-mist">“{disputeNote}”</span>
        </p>
      )}

      {/* Captain: sign, or object. */}
      {mySide && !objecting && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={confirm.isPending}
            onClick={() => confirm.mutate()}
            className="flex-1 rounded-xl bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-primary-foreground disabled:opacity-50"
          >
            {confirm.isPending ? (
              <Loader2 className="mx-auto size-4 animate-spin" />
            ) : (
              "This is right — sign"
            )}
          </button>
          <button
            type="button"
            onClick={() => setObjecting(true)}
            className="shrink-0 rounded-xl border border-destructive/40 px-4 text-[11px] font-bold uppercase tracking-[0.2em] text-destructive"
          >
            Object
          </button>
        </div>
      )}

      {mySide && objecting && (
        <div className="mt-3 space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 1000))}
            rows={3}
            placeholder="What is wrong with this sheet?"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-destructive/50"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={note.trim().length < 2 || dispute.isPending}
              onClick={() => dispute.mutate()}
              className="flex-1 rounded-xl border border-destructive/40 bg-destructive/10 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-destructive disabled:opacity-50"
            >
              {dispute.isPending ? (
                <Loader2 className="mx-auto size-4 animate-spin" />
              ) : (
                "Send objection"
              )}
            </button>
            <button
              type="button"
              onClick={() => setObjecting(false)}
              className="shrink-0 rounded-xl border border-border px-4 text-[11px] font-bold uppercase tracking-[0.2em] text-mist"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Organizer: submit, or take it back. */}
      {canOrganize && (
        <div className="mt-3 flex gap-2">
          {(status === "draft" || status === "disputed") && (
            <button
              type="button"
              disabled={submit.isPending}
              onClick={() => submit.mutate()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-glow/40 bg-emerald-glow/10 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow disabled:opacity-50"
            >
              {submit.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <>
                  <Send className="size-3.5" />
                  {status === "disputed" ? "Resubmit to captains" : "Send to captains"}
                </>
              )}
            </button>
          )}
          {status !== "draft" && (
            <button
              type="button"
              disabled={reopen.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    "Reopen this sheet? Both signatures are cleared and the captains have to sign again.",
                  )
                )
                  reopen.mutate();
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-mist disabled:opacity-50"
            >
              <RotateCcw className="size-3.5" /> Reopen
            </button>
          )}
        </div>
      )}

      {status === "pending_confirm" && !mySide && !canOrganize && (
        <p className="mt-2 text-[12px] text-mist">Waiting on the captains to sign.</p>
      )}
    </div>
  );
}
