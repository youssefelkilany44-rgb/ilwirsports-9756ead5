/**
 * Host email composer sheet.
 *
 * Lets the host pick a premium ILWIR transactional template (operational
 * emails only — never marketing) and dispatch it to active participants.
 * Server enforces the 2/day cap; UI surfaces remaining quota & reasons.
 *
 * Realtime: subscribes to `session_email_dispatches` (+ `email_send_log`)
 * filtered by session so the in-sheet delivery panel updates the instant
 * the worker writes a row. No 4s polling fallback.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Mail,
  Loader2,
  ChevronRight,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronDown,
  History,
  Download,
  RotateCw,
  WifiOff,
  RefreshCw,
} from "lucide-react";

import { PremiumSheet, PremiumButton } from "@/components/ui/ilwir";
import {
  sendSessionEmail,
  getSessionEmailQuota,
  getSessionEmailDelivery,
  getSessionEmailHistory,
  resendSessionEmail,
} from "@/lib/email/session-email.functions";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";

const ALLOWED: { name: string; label: string; description: string; critical?: boolean }[] = [
  {
    name: "session-prep",
    label: "24h Prep",
    description: "Discipline + readiness note the day before.",
  },
  { name: "session-arrival", label: "3h Arrival", description: "Final reminder a few hours out." },
  { name: "check-in-open", label: "Check-in Open", description: "Doors are open — bring the QR." },
  {
    name: "session-thank-you",
    label: "Thank You",
    description: "Quiet, gracious post-session note.",
  },
  {
    name: "host-announcement",
    label: "Announcement",
    description: "A short message from you to the squad.",
  },
  {
    name: "ramadan-adjustment",
    label: "Ramadan Timing",
    description: "Updated timing for the holy month.",
  },
  {
    name: "session-rescheduled",
    label: "Rescheduled",
    description: "New time confirmed.",
    critical: true,
  },
  {
    name: "venue-update",
    label: "Venue Update",
    description: "Pitch / location change.",
    critical: true,
  },
  {
    name: "weather-alert",
    label: "Weather Alert",
    description: "Heads-up about conditions.",
    critical: true,
  },
  {
    name: "session-cancelled",
    label: "Cancelled",
    description: "Session is off — respectful notice.",
    critical: true,
  },
];

type Props = {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  sessionTitle: string;
};

function csvEscape(v: string | number): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function EmailParticipantsSheet({ open, onClose, sessionId, sessionTitle }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [vars, setVars] = useState<Record<string, string>>({});
  const [batch, setBatch] = useState<{
    key: string;
    enqueued: number;
    toastId: string | number;
  } | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  // Per-recipient resend state: "pending" while in flight, "sent" / "failed"
  // after the server confirms. We keep terminal entries so repeat clicks
  // can't be made until the row is reset by a fresh batch.
  const [resendState, setResendState] = useState<
    Record<string, { status: "pending" | "sent" | "failed"; at: number; reason?: string }>
  >({});
  // Pagination for the recipient list + history.
  const RECIPIENT_PAGE = 25;
  const HISTORY_PAGE = 5;
  const [recipientLimit, setRecipientLimit] = useState(RECIPIENT_PAGE);
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE);
  // Realtime channel status: "ok" while SUBSCRIBED, "degraded" otherwise.
  const [rtStatus, setRtStatus] = useState<"ok" | "degraded">("ok");
  const [lastRtAt, setLastRtAt] = useState<number>(() => Date.now());

  const sendFn = useServerFn(sendSessionEmail);
  const quotaFn = useServerFn(getSessionEmailQuota);

  const deliveryFn = useServerFn(getSessionEmailDelivery);
  const historyFn = useServerFn(getSessionEmailHistory);
  const resendFn = useServerFn(resendSessionEmail);
  const qc = useQueryClient();

  const quota = useQuery({
    queryKey: ["session-email-quota", sessionId],
    queryFn: () => quotaFn({ data: { session_id: sessionId } }),
    enabled: open,
  });

  const delivery = useQuery({
    queryKey: ["session-email-delivery", sessionId, batch?.key],
    queryFn: () => deliveryFn({ data: { session_id: sessionId, batch_key: batch!.key } }),
    enabled: !!batch,
  });

  const history = useQuery({
    queryKey: ["session-email-history", sessionId],
    queryFn: () => historyFn({ data: { session_id: sessionId } }),
    enabled: open && showHistory,
  });

  // Realtime: invalidate the active delivery + history queries on any new
  // dispatch / log row for this session. We also track channel status so
  // we can show an inline fallback if the subscription stops updating.
  useEffect(() => {
    if (!open) return;
    const onChange = () => {
      setLastRtAt(Date.now());
      if (batch) {
        qc.invalidateQueries({
          queryKey: ["session-email-delivery", sessionId, batch.key],
        });
      }
      qc.invalidateQueries({ queryKey: ["session-email-history", sessionId] });
    };
    const cleanup = createSafeChannel(
      `email-delivery:${sessionId}`,
      (ch) => {
        ch.on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "session_email_dispatches",
            filter: `session_id=eq.${sessionId}`,
          },
          onChange,
        ).on(
          "postgres_changes",
          { event: "*", schema: "public", table: "email_send_log" },
          onChange,
        );
      },
      (status) => {
        if (status === "SUBSCRIBED") {
          setRtStatus("ok");
          setLastRtAt(Date.now());
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setRtStatus("degraded");
        }
      },
    );
    return cleanup;
  }, [open, sessionId, batch, qc]);

  // While a batch is in flight and the channel is degraded, poll every 6s
  // as a fallback so counts still progress.
  useEffect(() => {
    if (!batch || rtStatus !== "degraded") return;
    const id = window.setInterval(() => {
      qc.invalidateQueries({
        queryKey: ["session-email-delivery", sessionId, batch.key],
      });
    }, 6000);
    return () => window.clearInterval(id);
  }, [batch, rtStatus, sessionId, qc]);
  // Reset per-batch UI state when a new batch starts.
  useEffect(() => {
    setResendState({});
    setRecipientLimit(RECIPIENT_PAGE);
  }, [batch?.key]);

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
        const toastId = toast.loading(`Queued for ${res.sent} — confirming delivery…`);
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

  async function handleResend(recipient: string) {
    if (!batch) return;
    const existing = resendState[recipient];
    // Guardrail: block repeat clicks while a previous attempt is in flight
    // or has already succeeded for this batch.
    if (existing && (existing.status === "pending" || existing.status === "sent")) {
      return;
    }
    setResendState((s) => ({ ...s, [recipient]: { status: "pending", at: Date.now() } }));
    try {
      const res = await resendFn({
        data: { session_id: sessionId, batch_key: batch.key, recipient_email: recipient },
      });
      if (res.ok) {
        toast.success(`Resent to ${recipient}`);
        setResendState((s) => ({
          ...s,
          [recipient]: { status: "sent", at: Date.now() },
        }));
      } else {
        const reason = res.reason ?? "unknown";
        toast.error(`Resend failed: ${reason}`);
        setResendState((s) => ({
          ...s,
          [recipient]: { status: "failed", at: Date.now(), reason },
        }));
      }
      qc.invalidateQueries({ queryKey: ["session-email-delivery", sessionId, batch.key] });
      qc.invalidateQueries({ queryKey: ["session-email-history", sessionId] });
    } catch (e: any) {
      const reason = e?.message ?? "Resend failed";
      toast.error(reason);
      setResendState((s) => ({
        ...s,
        [recipient]: { status: "failed", at: Date.now(), reason },
      }));
    }
  }

  function exportHistoryCsv() {
    const rows = history.data?.batches ?? [];
    if (rows.length === 0) {
      toast.error("No history to export");
      return;
    }
    const header = ["sent_at", "template", "total", "delivered", "failed", "skipped", "batch_key"];
    const body = rows.map((b) =>
      [b.created_at, b.template_name, b.total, b.sent, b.failed, b.skipped, b.batch_key]
        .map(csvEscape)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...body].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `email-history-${sessionId.slice(0, 8)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <PremiumSheet open={open} onClose={onClose} title="Email participants">
      <div className="space-y-5">
        <div className="rounded-2xl border border-emerald-500/15 bg-emerald-500/5 px-4 py-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-300/80">
                Daily quota
              </p>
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
              {!delivery.data.settled && rtStatus === "ok" && (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-300/80" />
              )}
            </div>
            {rtStatus === "degraded" && !delivery.data.settled && (
              <div
                role="status"
                aria-live="polite"
                className="mt-2 flex items-start justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100"
              >
                <span className="inline-flex items-start gap-2">
                  <WifiOff className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>
                    Live updates paused. Falling back to refresh every 6s.
                    {lastRtAt > 0 && (
                      <span className="ml-1 text-amber-200/70">
                        Last update {Math.round((Date.now() - lastRtAt) / 1000)}s ago.
                      </span>
                    )}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    qc.invalidateQueries({
                      queryKey: ["session-email-delivery", sessionId, batch.key],
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100 hover:bg-amber-500/20"
                >
                  <RefreshCw className="h-2.5 w-2.5" /> Refresh
                </button>
              </div>
            )}
            <p className="mt-1 text-sm font-semibold text-pearl">
              Delivered {delivery.data.delivered} · Failed {delivery.data.failed} · Skipped{" "}
              {delivery.data.skipped}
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
                {showDetail ? "Hide" : "Show"} recipients ({delivery.data.items.length})
              </button>
            )}
            {showDetail && (
              <>
                <ul className="mt-3 space-y-1.5">
                  {delivery.data.items.slice(0, recipientLimit).map((it, i) => {
                    const failed = it.status === "failed" || it.status === "bounced";
                    const skipped = it.status === "skipped" || it.reason === "suppressed";
                    const canResend = failed || skipped;
                    const rs = resendState[it.recipient];
                    const resendDisabled =
                      !!rs && (rs.status === "pending" || rs.status === "sent");
                    return (
                      <li
                        key={`${it.recipient}-${i}`}
                        className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-card/40 px-3 py-2 text-[11px]"
                      >
                        <span className="min-w-0 flex-1 truncate text-mist">{it.recipient}</span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-pearl">
                          {it.status === "delivered" && (
                            <CheckCircle2 className="h-3 w-3 text-emerald-300" />
                          )}
                          {failed && <XCircle className="h-3 w-3 text-rose-300" />}
                          {it.status === "queued" && <Clock className="h-3 w-3 text-amber-300" />}
                          <span className="capitalize">{it.status}</span>
                          {it.reason && (
                            <span
                              className="ml-1 max-w-[120px] truncate text-mist"
                              title={it.reason}
                            >
                              · {it.reason}
                            </span>
                          )}
                          {canResend && (
                            <button
                              type="button"
                              onClick={() => handleResend(it.recipient)}
                              disabled={resendDisabled}
                              aria-live="polite"
                              className={`ml-2 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] disabled:cursor-not-allowed disabled:opacity-60 ${
                                rs?.status === "sent"
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-100"
                                  : rs?.status === "failed"
                                    ? "border-rose-500/40 bg-rose-500/10 text-rose-100 hover:bg-rose-500/15"
                                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/15"
                              }`}
                            >
                              {rs?.status === "pending" ? (
                                <>
                                  <Loader2 className="h-2.5 w-2.5 animate-spin" /> Sending…
                                </>
                              ) : rs?.status === "sent" ? (
                                <>
                                  <CheckCircle2 className="h-2.5 w-2.5" /> Resent
                                </>
                              ) : rs?.status === "failed" ? (
                                <>
                                  <RotateCw className="h-2.5 w-2.5" /> Retry
                                </>
                              ) : (
                                <>
                                  <RotateCw className="h-2.5 w-2.5" /> Resend
                                </>
                              )}
                            </button>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {delivery.data.items.length > recipientLimit && (
                  <button
                    type="button"
                    onClick={() => setRecipientLimit((n) => n + RECIPIENT_PAGE)}
                    className="mt-2 w-full rounded-lg border border-border/60 bg-card/40 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist hover:text-pearl"
                  >
                    Show {Math.min(RECIPIENT_PAGE, delivery.data.items.length - recipientLimit)}{" "}
                    more
                  </button>
                )}
              </>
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
              <p className="mt-2 text-[12px] leading-relaxed text-mist">
                {pickedEntry.description}
              </p>
            </div>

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

        {/* Delivery history — collapsible. Realtime keeps it fresh. */}
        <div className="rounded-2xl border border-border bg-card/40">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
            aria-expanded={showHistory}
          >
            <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-mist">
              <History className="h-3.5 w-3.5" /> Delivery history
            </span>
            <ChevronDown
              className={`h-4 w-4 text-mist transition motion-reduce:transition-none ${showHistory ? "rotate-180" : ""}`}
            />
          </button>
          {showHistory && (
            <div className="border-t border-border/60 px-4 py-3">
              {history.isLoading ? (
                <p className="text-[11px] text-mist">Loading…</p>
              ) : (history.data?.batches ?? []).length === 0 ? (
                <p className="text-[11px] text-mist">No emails sent yet for this session.</p>
              ) : (
                <>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[10px] uppercase tracking-[0.22em] text-mist">
                      Showing {Math.min(historyLimit, history.data!.batches.length)} of{" "}
                      {history.data!.batches.length} batches
                    </p>
                    <button
                      type="button"
                      onClick={exportHistoryCsv}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-pearl hover:border-emerald-500/40"
                    >
                      <Download className="h-3 w-3" /> CSV
                    </button>
                  </div>
                  <ul className="space-y-1.5">
                    {history.data!.batches.slice(0, historyLimit).map((b) => (
                      <li
                        key={b.batch_key}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card/60 px-3 py-2 text-[11px]"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-pearl">
                            {b.template_name}
                          </span>
                          <span className="block text-mist">
                            {new Date(b.created_at).toLocaleString()}
                          </span>
                        </span>
                        <span className="shrink-0 text-pearl">
                          <span className="text-emerald-300">{b.sent}</span>
                          <span className="text-mist"> / </span>
                          <span className="text-rose-300">{b.failed}</span>
                          <span className="text-mist"> / </span>
                          <span className="text-amber-300">{b.skipped}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {history.data!.batches.length > historyLimit && (
                    <button
                      type="button"
                      onClick={() => setHistoryLimit((n) => n + HISTORY_PAGE)}
                      className="mt-2 w-full rounded-lg border border-border/60 bg-card/40 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist hover:text-pearl"
                    >
                      Show more
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </PremiumSheet>
  );
}
