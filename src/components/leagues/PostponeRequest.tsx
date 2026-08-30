/**
 * Asking to move a match, and the organizer's answer.
 *
 * `league_fixture_status` has carried 'postponed' since the first league
 * migration and nothing ever wrote it, so a washed-out matchday had no
 * representation at all. Either captain files a reason; the organizer decides.
 */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarX, Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { decidePostponement, requestPostponement } from "@/lib/league-postponement.functions";

export function PostponeRequest({
  fixtureId,
  fixtureStatus,
  requestedAt,
  reason,
  decision,
  canRequest,
  canDecide,
}: {
  fixtureId: string;
  fixtureStatus: string;
  requestedAt: string | null;
  reason: string | null;
  decision: string | null;
  canRequest: boolean;
  canDecide: boolean;
}) {
  const qc = useQueryClient();
  const requestFn = useServerFn(requestPostponement);
  const decideFn = useServerFn(decidePostponement);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["league-team-fixtures"] });
    qc.invalidateQueries({ queryKey: ["league-fixtures"] });
    qc.invalidateQueries({ queryKey: ["league-postpone-queue"] });
  };

  const ask = useMutation({
    mutationFn: () => requestFn({ data: { fixture_id: fixtureId, reason: note.trim() } }),
    onSuccess: () => {
      setAsking(false);
      setNote("");
      refresh();
      toast.success("Sent to the organizer");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not send that request"),
  });

  const decide = useMutation({
    mutationFn: (approve: boolean) => decideFn({ data: { fixture_id: fixtureId, approve } }),
    onSuccess: (_r, approve) => {
      refresh();
      toast.success(approve ? "Fixture postponed" : "Request declined");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save that decision"),
  });

  if (fixtureStatus === "postponed") {
    return (
      <p className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-gold">
        <CalendarX className="size-3" /> Postponed — awaiting a new date
      </p>
    );
  }
  if (fixtureStatus === "void") {
    return (
      <p className="inline-flex items-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-destructive">
        <X className="size-3" /> Void — does not count
      </p>
    );
  }

  const pending = !!requestedAt && !decision;

  if (pending) {
    return (
      <div className="rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
          Postponement requested
        </p>
        {reason && <p className="mt-1 text-[13px] text-mist">“{reason}”</p>}
        {canDecide ? (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={decide.isPending}
              onClick={() => decide.mutate(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-gold/45 bg-gold/15 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-gold disabled:opacity-50"
            >
              <Check className="size-3.5" /> Postpone it
            </button>
            <button
              type="button"
              disabled={decide.isPending}
              onClick={() => decide.mutate(false)}
              className="shrink-0 rounded-xl border border-border px-4 text-[11px] font-bold uppercase tracking-[0.2em] text-mist disabled:opacity-50"
            >
              Keep it on
            </button>
          </div>
        ) : (
          <p className="mt-2 text-[12px] text-mist">With the organizer.</p>
        )}
      </div>
    );
  }

  if (decision === "declined") {
    return (
      <p className="text-[12px] text-mist">
        A postponement was requested and declined — this match is still on.
      </p>
    );
  }

  if (!canRequest) return null;

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-mist"
      >
        <CalendarX className="size-3" /> Ask to move this match
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-2xl border border-border bg-card/40 p-3">
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 500))}
        rows={3}
        placeholder="Why does this match need to move?"
        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-gold/50"
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={note.trim().length < 2 || ask.isPending}
          onClick={() => ask.mutate()}
          className="flex-1 rounded-xl border border-gold/40 bg-gold/10 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-gold disabled:opacity-50"
        >
          {ask.isPending ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Send request"}
        </button>
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="shrink-0 rounded-xl border border-border px-4 text-[11px] font-bold uppercase tracking-[0.2em] text-mist"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
