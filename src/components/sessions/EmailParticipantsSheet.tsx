/**
 * Host email composer sheet.
 *
 * Lets the host pick a premium ILWIR transactional template (operational
 * emails only — never marketing) and dispatch it to active participants.
 * Server enforces the 2/day cap; UI surfaces remaining quota & reasons.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Mail, Loader2, ChevronRight, ShieldAlert, CheckCircle2, XCircle, Clock, ChevronDown } from "lucide-react";
import { PremiumSheet, PremiumButton } from "@/components/ui/ilwir";
import {
  sendSessionEmail,
  getSessionEmailQuota,
  getSessionEmailDelivery,
} from "@/lib/email/session-email.functions";

const ALLOWED: { name: string; label: string; description: string; critical?: boolean }[] = [
  { name: "session-prep", label: "24h Prep", description: "Discipline + readiness note the day before." },
  { name: "session-arrival", label: "3h Arrival", description: "Final reminder a few hours out." },
  { name: "check-in-open", label: "Check-in Open", description: "Doors are open — bring the QR." },
  { name: "session-thank-you", label: "Thank You", description: "Quiet, gracious post-session note." },
  { name: "host-announcement", label: "Announcement", description: "A short message from you to the squad." },
  { name: "ramadan-adjustment", label: "Ramadan Timing", description: "Updated timing for the holy month." },
  { name: "session-rescheduled", label: "Rescheduled", description: "New time confirmed.", critical: true },
  { name: "venue-update", label: "Venue Update", description: "Pitch / location change.", critical: true },
  { name: "weather-alert", label: "Weather Alert", description: "Heads-up about conditions.", critical: true },
  { name: "session-cancelled", label: "Cancelled", description: "Session is off — respectful notice.", critical: true },
];

type Props = {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  sessionTitle: string;
};

export function EmailParticipantsSheet({ open, onClose, sessionId, sessionTitle }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [vars, setVars] = useState<Record<string, string>>({});
  const [batch, setBatch] = useState<{ key: string; enqueued: number; toastId: string | number } | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const sendFn = useServerFn(sendSessionEmail);
  const quotaFn = useServerFn(getSessionEmailQuota);
  const deliveryFn = useServerFn(getSessionEmailDelivery);

  const quota = useQuery({
    queryKey: ["session-email-quota", sessionId],
    queryFn: () => quotaFn({ data: { session_id: sessionId } }),
    enabled: open,
  });

  const delivery = useQuery({
    queryKey: ["session-email-delivery", sessionId, batch?.key],
    queryFn: () =>
      deliveryFn({ data: { session_id: sessionId, batch_key: batch!.key } }),
    enabled: !!batch,
    refetchInterval: batch ? (q) => (q.state.data?.settled ? false : 4000) : false,
  });

  // Toast lifecycle: queued → delivered/failed
  useEffect(() => {
    if (!batch || !delivery.data) return;
    if (delivery.data.settled) {
      const { delivered, failed, skipped } = delivery.data;
      if (failed === 0 && skipped === 0) {
        toast.success(`✓ Delivered to ${delivered}`, { id: batch.toastId });
      } else {
        toast.success(
          `${delivered} delivered · ${failed} failed${skipped ? ` · ${skipped} skipped` : ""}`,
          { id: batch.toastId },
        );
      }
    }
  }, [batch, delivery.data]);

  const mutation = useMutation({
    mutationFn: () =>
      sendFn({
        data: {
          session_id: sessionId,
          template_name: picked!,
          template_data: vars,
        },
      }),
    onSuccess: (res: any) => {
      if (res.ok) {
        const toastId = toast.loading(
          `Queued for ${res.sent} — confirming delivery…`,
        );
        setBatch({ key: res.batchKey, enqueued: res.sent, toastId });
        quota.refetch();
      } else {
        toast.error(res.message ?? "Could not send");
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Send failed"),
  });

  const pickedEntry = useMemo(() => ALLOWED.find((t) => t.name === picked), [picked]);
  const remaining = quota.data?.remaining ?? 2;

  return (
    <PremiumSheet open={open} onClose={onClose} title="Email participants">
      <div className="space-y-5">
        <div className="rounded-2xl border border-emerald-500/15 bg-emerald-500/5 px-4 py-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-300/80">Daily quota</p>
              <p className="mt-1 text-sm font-semibold text-pearl">
                {quota.isLoading ? "…" : `${remaining} of ${quota.data?.cap ?? 2} remaining`}
              </p>
            </div>
            <Mail className="h-5 w-5 text-emerald-300/80" />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-mist">
            Critical alerts (cancellation, weather, venue, reschedule) bypass the cap.
          </p>
        </div>

        {batch && delivery.data && (
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3">
            <div className="flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-300/80">
                {delivery.data.settled ? "Delivery complete" : "Confirming delivery…"}
              </p>
              {!delivery.data.settled && <Loader2 className="h-4 w-4 animate-spin text-emerald-300/80" />}
            </div>
            <p className="mt-1 text-sm font-semibold text-pearl">
              Delivered {delivery.data.delivered} · Failed {delivery.data.failed} · Skipped {delivery.data.skipped}
              {delivery.data.queued > 0 ? ` · Queued ${delivery.data.queued}` : ""}
            </p>
            {delivery.data.items.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDetail((v) => !v)}
                className="mt-2 inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.22em] text-mist hover:text-pearl"
                aria-expanded={showDetail}
              >
                <ChevronDown
                  className={`h-3 w-3 transition motion-reduce:transition-none ${showDetail ? "rotate-180" : ""}`}
                />
                {showDetail ? "Hide" : "Show"} recipients
              </button>
            )}
            {showDetail && (
              <ul className="mt-3 space-y-1.5">
                {delivery.data.items.map((it, i) => (
                  <li
                    key={`${it.recipient}-${i}`}
                    className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-card/40 px-3 py-2 text-[11px]"
                  >
                    <span className="truncate text-mist">{it.recipient}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-pearl">
                      {it.status === "delivered" && <CheckCircle2 className="h-3 w-3 text-emerald-300" />}
                      {(it.status === "failed" || it.status === "bounced") && <XCircle className="h-3 w-3 text-rose-300" />}
                      {(it.status === "queued") && <Clock className="h-3 w-3 text-amber-300" />}
                      <span className="capitalize">{it.status}</span>
                      {it.reason && (
                        <span className="ml-1 truncate text-mist" title={it.reason}>
                          · {it.reason}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {delivery.data.settled && (
              <button
                type="button"
                onClick={() => {
                  setBatch(null);
                  setShowDetail(false);
                  setPicked(null);
                  setVars({});
                  onClose();
                }}
                className="mt-3 w-full rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[12px] font-semibold uppercase tracking-[0.22em] text-emerald-200 hover:bg-emerald-500/15"
              >
                Done
              </button>
            )}
          </div>
        )}


        {!batch && !picked && (
          <ul className="space-y-2">
            {ALLOWED.map((t) => (
              <li key={t.name}>
                <button
                  onClick={() => setPicked(t.name)}
                  disabled={remaining === 0 && !t.critical}
                  className="group flex w-full items-center justify-between rounded-2xl border border-border bg-card px-4 py-3 text-left transition hover:border-emerald-500/40 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-pearl">{t.label}</span>
                      {t.critical && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[9px] uppercase tracking-[0.18em] text-amber-300">
                          <ShieldAlert className="h-2.5 w-2.5" />
                          Critical
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[12px] leading-relaxed text-mist">{t.description}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-mist transition group-hover:text-emerald-300" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {!batch && picked && pickedEntry && (
          <div className="space-y-4">
            <button
              onClick={() => {
                setPicked(null);
                setVars({});
              }}
              className="text-[11px] uppercase tracking-[0.22em] text-mist"
            >
              ← Choose another
            </button>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-[10px] uppercase tracking-[0.28em] text-mist">Template</p>
              <p className="mt-1 text-sm font-semibold text-pearl">{pickedEntry.label}</p>
              <p className="mt-2 text-[12px] leading-relaxed text-mist">{pickedEntry.description}</p>
            </div>

            {/* Optional inline fields for the more dynamic templates */}
            {pickedEntry.name === "host-announcement" && (
              <div className="space-y-2">
                <input
                  className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl placeholder:text-mist"
                  placeholder="Headline (subject line)"
                  value={vars.headline ?? ""}
                  onChange={(e) => setVars((v) => ({ ...v, headline: e.target.value }))}
                />
                <textarea
                  className="min-h-[88px] w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl placeholder:text-mist"
                  placeholder="Your message to the squad"
                  value={vars.bodyText ?? ""}
                  onChange={(e) => setVars((v) => ({ ...v, bodyText: e.target.value }))}
                />
              </div>
            )}
            {(pickedEntry.name === "session-rescheduled" ||
              pickedEntry.name === "ramadan-adjustment") && (
              <input
                className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl placeholder:text-mist"
                placeholder="New time (e.g. Saturday 9:00 PM)"
                value={vars.newWhen ?? ""}
                onChange={(e) => setVars((v) => ({ ...v, newWhen: e.target.value }))}
              />
            )}
            {pickedEntry.name === "session-cancelled" && (
              <input
                className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl placeholder:text-mist"
                placeholder="Reason (e.g. venue closure)"
                value={vars.reason ?? ""}
                onChange={(e) => setVars((v) => ({ ...v, reason: e.target.value }))}
              />
            )}
            {pickedEntry.name === "venue-update" && (
              <input
                className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl placeholder:text-mist"
                placeholder="What changed (e.g. moved to Pitch 4)"
                value={vars.note ?? ""}
                onChange={(e) => setVars((v) => ({ ...v, note: e.target.value }))}
              />
            )}
            {pickedEntry.name === "weather-alert" && (
              <div className="space-y-2">
                <input
                  className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl placeholder:text-mist"
                  placeholder="Forecast (e.g. Heavy rain expected)"
                  value={vars.forecast ?? ""}
                  onChange={(e) => setVars((v) => ({ ...v, forecast: e.target.value }))}
                />
                <input
                  className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl placeholder:text-mist"
                  placeholder="Guidance for participants"
                  value={vars.guidance ?? ""}
                  onChange={(e) => setVars((v) => ({ ...v, guidance: e.target.value }))}
                />
              </div>
            )}

            <PremiumButton
              onClick={() => mutation.mutate()}
              disabled={mutation.isPending}
              className="w-full"
            >
              {mutation.isPending ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Sending…
                </span>
              ) : (
                `Send to ${sessionTitle}`
              )}
            </PremiumButton>
          </div>
        )}
      </div>
    </PremiumSheet>
  );
}
