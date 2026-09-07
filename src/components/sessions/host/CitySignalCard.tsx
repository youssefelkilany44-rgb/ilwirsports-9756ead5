import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Megaphone, RotateCcw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getSessionSignalStatus, retrySessionSignal } from "@/lib/session-signal.functions";

/**
 * City Signal — the Host Operations window into the automatic
 * session broadcast (Plus perk). Shows the eligible audience right now,
 * the last send (recipients / opens / taps / joins since), and a
 * dedupe-safe retry. Read-only until the host taps retry; the retry
 * reuses every gate (tier, quiet hours, frequency cap, opt-out).
 */
export function CitySignalCard({ sessionId }: { sessionId: string }) {
  const qc = useQueryClient();
  const statusFn = useServerFn(getSessionSignalStatus);
  const retryFn = useServerFn(retrySessionSignal);
  const [retrying, setRetrying] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["session-signal", sessionId],
    queryFn: () => statusFn({ data: { sessionId } }),
    retry: false,
    staleTime: 30_000,
  });

  async function onRetry() {
    setRetrying(true);
    try {
      const res = await retryFn({ data: { sessionId } });
      if ((res as { broadcast?: boolean }).broadcast) {
        toast.success(`Signal sent to ${(res as { recipients?: number }).recipients ?? 0} nearby players`);
      } else {
        const reason = (res as { reason?: string }).reason;
        toast.info(
          reason === "quiet_hours"
            ? "Quiet hours — the signal will hold until 08:00 KL."
            : reason === "frequency_capped"
              ? "Nearby players already heard from you today — try again tomorrow."
              : reason === "no_audience"
                ? "No matching residents yet — share the link manually."
                : "Signal held — nothing new to reach.",
        );
      }
      qc.invalidateQueries({ queryKey: ["session-signal", sessionId] });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not retry the signal");
    } finally {
      setRetrying(false);
    }
  }

  return (
    <section
      aria-label="City Signal broadcast status"
      className="rounded-2xl border border-gold/20 bg-card/60 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Megaphone className="h-4 w-4 shrink-0 text-gold" aria-hidden />
          <h3 className="truncate text-[11px] font-bold uppercase tracking-[0.24em] text-pearl">
            City Signal
          </h3>
        </div>
        {data?.canRetry ? (
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold transition hover:bg-gold/20 disabled:opacity-50"
          >
            {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden />}
            {retrying ? "Sending…" : "Retry signal"}
          </button>
        ) : null}
      </div>

      <div aria-live="polite" className="mt-3">
        {isLoading ? (
          <p className="text-xs text-mist">Checking who this session can reach…</p>
        ) : isError || !data ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-mist">Couldn&apos;t load signal status.</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex min-h-9 items-center rounded-full border border-border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist"
            >
              Retry
            </button>
          </div>
        ) : !data.eligible ? (
          <p className="text-xs leading-relaxed text-mist">
            City Signal is a Plus perk — it notifies matching nearby players the moment you
            publish. Upgrade to switch it on for this session.
          </p>
        ) : (
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-border/70 bg-background/50 px-2 py-2.5">
              <dt className="text-[9px] font-bold uppercase tracking-[0.18em] text-mist">Reach now</dt>
              <dd className="mt-0.5 font-display text-lg font-bold text-pearl">{data.audienceCount}</dd>
            </div>
            <div className="rounded-xl border border-border/70 bg-background/50 px-2 py-2.5">
              <dt className="text-[9px] font-bold uppercase tracking-[0.18em] text-mist">Notified</dt>
              <dd className="mt-0.5 font-display text-lg font-bold text-pearl">{data.delivery.sent}</dd>
            </div>
            <div className="rounded-xl border border-border/70 bg-background/50 px-2 py-2.5">
              <dt className="text-[9px] font-bold uppercase tracking-[0.18em] text-mist">Taps · Joins</dt>
              <dd className="mt-0.5 font-display text-lg font-bold text-pearl">
                {data.delivery.clicked} · {data.delivery.joinsSinceSend}
              </dd>
            </div>
          </dl>
        )}
        {data?.retryHint && !isLoading && !isError ? (
          <p className="mt-2 text-[11px] leading-relaxed text-mist">{data.retryHint}</p>
        ) : null}
        {data && data.eligible && data.delivery.lastSentAt ? (
          <p className="mt-1.5 text-[10px] uppercase tracking-[0.18em] text-mist">
            Last send {new Date(data.delivery.lastSentAt).toLocaleString()}
          </p>
        ) : null}
      </div>
    </section>
  );
}
