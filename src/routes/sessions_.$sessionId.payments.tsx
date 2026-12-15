import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Check, X, ImageIcon, Loader2, MessageCircle, Send, Trash2, Upload, MapPin, ChevronDown, ShieldAlert, ScrollText, RefreshCcw, ZoomIn, ZoomOut, Ban, UserX, QrCode, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { motion, AnimatePresence } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { createRealtimeInvalidator } from "@/lib/realtime-invalidation";
import { normalizeJoinedPaymentPlayers, packageLabel, partitionSessionPaymentRows, playersWithoutPayment } from "@/lib/session-payment-roster";
import { requireAuthClient, getClientUserId } from "@/lib/require-auth-client";
import {
  analyzeReceipt,
  clearDemoPayments,
  createSamplePayment,
  decidePayment,
  listJoinedParticipants,
  listPaymentAuditLogs,
  listPaymentMessages,
  listSessionPayments,
  sendPaymentMessage,
  markPaymentReviewed,
  moderateParticipant,
  revokeParticipantQr,
  confirmVenuePayment,
} from "@/lib/payments-flow.functions";
import { ReceiptModal, getAiBadge, aiBadgeTone } from "@/components/sessions/ReceiptModal";
import { PrivateReceiptImage } from "@/components/sessions/PrivateReceiptImage";
import { HostPaymentWhatsAppButton } from "@/components/sessions/HostPaymentWhatsAppButton";


/**
 * A server function can answer a transient failure with a soft-fallback
 * envelope ({ fallback: true, ... }) and HTTP 200. That resolves as data, not
 * as an error, so isError stays false. Treat it as the failed read it is:
 * never render it as "this was deleted" or "you have none". Same standard as
 * the My Sessions list (see _tabs.sessions.tsx).
 */
function isSoftFallback(value: unknown): boolean {
  return (
    !!value && typeof value === "object" && (value as { fallback?: boolean }).fallback === true
  );
}

export const Route = createFileRoute("/sessions_/$sessionId/payments")({
  // Gated on the browser session (localStorage): render on the client, or a
  // direct load / deep link redirects a signed-in host to /login (2026-10-12).
  ssr: false,
  beforeLoad: async ({ params }) => {
    await requireAuthClient();
    const uid = getClientUserId();
    if (!uid) throw redirect({ to: "/login" });
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", params.sessionId)
      .maybeSingle();
    if (!session || session.host_id !== uid) {
      throw redirect({ to: "/sessions/$sessionId", params: { sessionId: params.sessionId } });
    }
  },
  head: () => ({ meta: [{ title: "Payments Console — ILWIR" }] }),
  component: PaymentsConsole,
});

type Decision = "approved" | "rejected" | "reupload_requested";
type FilterTab =
  | "all"
  | "pending"
  | "approved"
  | "rejected"
  | "blocked"
  | "suspicious"
  | "needs_review"
  | "low_confidence"
  | "suspicious_qr"
  | "missing_fields"
  | "venue"
  | "uploads";

const REJECT_REASON_KEYS = [
  "sd.pay.flag.amountMismatch",
  "sd.pay.flag.screenshotUnclear",
  "sd.pay.flag.receiverMismatch",
  "sd.pay.flag.suspiciousTransaction",
  "sd.pay.flag.invalidProof",
  "sd.pay.flag.croppedScreenshot",
] as const;

import { isSuspicious, buildHashCounts } from "@/lib/payment-suspicious";
import { BackButton } from "@/components/navigation/BackButton";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

function formatTime(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true })
    : d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function PaymentsConsole() {
  const { sessionId } = Route.useParams();
  const fn = useServerFn(listSessionPayments);
  const decide = useServerFn(decidePayment);
  const sample = useServerFn(createSamplePayment);
  const clearDemo = useServerFn(clearDemoPayments);
  const listParts = useServerFn(listJoinedParticipants);
  const listAudit = useServerFn(listPaymentAuditLogs);
  const analyze = useServerFn(analyzeReceipt);
  const markReviewed = useServerFn(markPaymentReviewed);
  const moderate = useServerFn(moderateParticipant);
  const revokeQr = useServerFn(revokeParticipantQr);
  const confirmVenue = useServerFn(confirmVenuePayment);
  const qc = useQueryClient();
  const { t } = useI18n();
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [receiptOpen, setReceiptOpen] = useState<any | null>(null);
  // Per-user moderation/venue/QR action in flight (keyed by user_id+kind).
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  type ConfirmKind = "block" | "remove" | "reinstate" | "revokeQr" | "confirmVenue";
  const [confirm, setConfirm] = useState<{
    kind: ConfirmKind;
    user_id: string;
    name: string;
  } | null>(null);

  async function reanalyze(id: string) {
    if (analyzing === id) return;
    setAnalyzing(id);
    try {
      const result: any = await analyze({ data: { payment_id: id } });
      if (result?.receipt_ocr_status === "failed") {
        toast.error(t("sd.pay.toast.reanalysisFailed"), {
          description: result?.receipt_ocr_error ?? undefined,
        });
      } else {
        toast.success(t("sd.pay.toast.reanalyzed"));
      }
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast.error(t("sd.pay.toast.reanalysisFailed"), { description: e?.message });
    } finally {
      setAnalyzing(null);
    }
  }

  async function clearReview(id: string) {
    const prev = qc.getQueryData<any[]>(queryKey);
    qc.setQueryData<any[]>(queryKey, (rs) =>
      (rs ?? []).map((r) => (r.id === id ? { ...r, manual_review_status: "reviewed" } : r)),
    );
    try {
      await markReviewed({ data: { payment_id: id } });
      toast.success(t("sd.pay.toast.markedReviewed"));
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      qc.setQueryData(queryKey, prev);
      toast.error(t("sd.pay.toast.markReviewedFailed"), { description: e?.message });
    }
  }

  async function moderateUser(
    user_id: string,
    action: "block" | "remove" | "reinstate",
    reason: string,
    notes?: string,
  ) {
    const key = `${user_id}:${action}`;
    setPendingAction(key);
    const fullReason = notes && notes.trim() ? `${reason}\n\n${notes.trim()}` : reason;
    const prev = qc.getQueryData<any[]>(queryKey);
    const newMod = action === "reinstate" ? "active" : action === "block" ? "blocked" : "removed";
    qc.setQueryData<any[]>(queryKey, (rs) =>
      (rs ?? []).map((r) =>
        r.user_id === user_id
          ? {
              ...r,
              moderation_status: newMod,
              moderation_reason: fullReason,
              moderated_at: new Date().toISOString(),
            }
          : r,
      ),
    );
    try {
      await moderate({ data: { session_id: sessionId, user_id, action, reason: fullReason } });
      const label =
        action === "block"
          ? t("sd.pay.mod.blocked")
          : action === "remove"
            ? t("sd.pay.mod.accessRemoved")
            : t("sd.pay.mod.accessRestored");
      toast.success(label, {
        description:
          action === "reinstate"
            ? t("sd.pay.mod.restoredBody")
            : t("sd.pay.mod.revokedBody"),
      });
      qc.invalidateQueries({ queryKey });
      qc.invalidateQueries({ queryKey: auditQueryKey });
    } catch (e: any) {
      qc.setQueryData(queryKey, prev);
      toast.error(t("sd.pay.toast.moderationFailed"), {
        description: e?.message ?? t("sd.pay.toast.serverRejected"),
        action: {
          label: t("sd.pay.retry"),
          onClick: () => moderateUser(user_id, action, reason, notes),
        },
      });
    } finally {
      setPendingAction((k) => (k === key ? null : k));
    }
  }

  async function revokeQrFor(user_id: string) {
    const key = `${user_id}:revokeQr`;
    setPendingAction(key);
    try {
      const res: any = await revokeQr({ data: { session_id: sessionId, user_id } });
      toast.success("QR revoked", {
        description: `${res?.invalidated ?? 0} active code(s) invalidated.`,
      });
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast.error(t("sd.pay.toast.revokeQrFailed"), {
        description: e?.message ?? t("sd.pay.toast.serverRejected"),
        action: { label: t("sd.pay.retry"), onClick: () => revokeQrFor(user_id) },
      });
    } finally {
      setPendingAction((k) => (k === key ? null : k));
    }
  }

  async function confirmVenueFor(user_id: string) {
    const key = `${user_id}:confirmVenue`;
    setPendingAction(key);
    try {
      await confirmVenue({ data: { session_id: sessionId, user_id } });
      toast.success(t("sd.pay.toast.venueConfirmed"), {
        description: t("sd.pay.toast.qrUnlocked"),
      });
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast.error(t("sd.pay.toast.confirmFailed"), {
        description: e?.message ?? t("sd.pay.toast.serverRejected"),
        action: { label: t("sd.pay.retry"), onClick: () => confirmVenueFor(user_id) },
      });
    } finally {
      setPendingAction((k) => (k === key ? null : k));
    }
  }

  const [openThread, setOpenThread] = useState<{ pid: string; name: string } | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoMethod, setDemoMethod] = useState<"venue" | "upload">("venue");
  const [demoParticipant, setDemoParticipant] = useState<string>("__host__");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [reject, setReject] = useState<{ id: string; mode: "reject" | "reupload" } | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);

  const queryKey = ["session-payments", sessionId];
  const joinedParticipantsQueryKey = ["session-joined-participants", sessionId] as const;
  const {
    data,
    isLoading,
    error: paymentsError,
  } = useQuery({
    queryKey,
    queryFn: () => fn({ data: { session_id: sessionId } }),
    refetchInterval: 15_000,
    // Cache profile-enriched rows briefly so back-and-forth navigation
    // (payments ↔ host ↔ scanner) doesn't re-fetch the same profile rows.
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: 1,
  });

  // A soft fallback is a failed read that arrives as data. Treat it as the
  // failure it is, so the host never reads "no payments" off a broken call.
  const loadFailed = !!paymentsError || isSoftFallback(data);

  // User-friendly toast on failure (e.g. profile/RLS hiccup) so the host
  // knows the list didn't silently come up empty.
  useEffect(() => {
    if (!loadFailed) return;
    const msg = (paymentsError as any)?.message ?? t("sd.pay.err.loadPaymentsFallback");
    toast.error(t("sd.pay.err.loadPayments"), {
      description: msg.length > 140 ? msg.slice(0, 137) + "…" : msg,
      action: {
        label: t("sd.pay.retry"),
        onClick: () => qc.invalidateQueries({ queryKey }),
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadFailed, qc, sessionId]);

  const { data: sessionMeta } = useQuery({
    queryKey: ["session-fee", sessionId],
    queryFn: async () => {
      const { data } = await supabase
        .from("sessions")
        .select("fee_cents, currency, title, slug, visibility, host_id")
        .eq("id", sessionId)
        .maybeSingle();
      return data;
    },
    staleTime: 5 * 60_000,
  });

  const {
    data: participants,
    isLoading: participantsLoading,
    error: participantsError,
  } = useQuery({
    queryKey: joinedParticipantsQueryKey,
    queryFn: () => listParts({ data: { session_id: sessionId } }),
    // A joined player can have no payment row at all. Always fetch the host's
    // live joined roster so the queue can name them without fabricating a
    // receipt or granting approval to an unsubmitted payment.
    enabled: true,
    refetchInterval: 15_000,
    staleTime: 15_000,
  });

  useEffect(() => {
    if (!participantsError) return;
    toast.error(t("sd.pay.err.loadParticipants"), {
      description: (participantsError as any)?.message ?? t("sd.pay.err.tryAgain"),
      action: {
        label: t("sd.pay.retry"),
        onClick: () => qc.invalidateQueries({ queryKey: joinedParticipantsQueryKey }),
      },
    });
  }, [participantsError, qc, sessionId]);

  const auditQueryKey = ["payment-audit", sessionId];
  const {
    data: audit,
    isLoading: auditLoading,
    error: auditError,
  } = useQuery({
    queryKey: auditQueryKey,
    queryFn: () => listAudit({ data: { session_id: sessionId } }),
    enabled: auditOpen,
    refetchInterval: auditOpen ? 10_000 : false,
    staleTime: 15_000,
  });

  useEffect(() => {
    if (!auditError) return;
    toast.error(t("sd.pay.err.loadAudit"), {
      description: (auditError as any)?.message ?? t("sd.pay.err.tryAgain"),
      action: {
        label: t("sd.pay.retry"),
        onClick: () => qc.invalidateQueries({ queryKey: auditQueryKey }),
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auditError, qc, sessionId]);

  useEffect(() => {
    const invalidations = createRealtimeInvalidator(qc);
    const invalidateSoon = invalidations.invalidate;
    const reconcile = () => {
      void qc.invalidateQueries({ queryKey });
      void qc.invalidateQueries({ queryKey: joinedParticipantsQueryKey });
      void qc.invalidateQueries({ queryKey: auditQueryKey });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") reconcile();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", reconcile);
    window.addEventListener("online", reconcile);

    const ch = supabase
      .channel(`payments-console-${sessionId}`)
      // participant_payments is NOT in the production realtime publication.
      // A subscription there was a dead listener. Participant changes (join /
      // leave) and the published payment audit ledger are the live signals;
      // the existing 15-second query fallback reconciles direct payer edits.
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          invalidateSoon(queryKey);
          invalidateSoon(joinedParticipantsQueryKey);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "payment_audit_logs",
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          invalidateSoon(auditQueryKey);
          invalidateSoon(queryKey);
          invalidateSoon(joinedParticipantsQueryKey);
        },
      );
    safeSubscribe(ch, (status) => {
      if (status === "SUBSCRIBED") reconcile();
    });
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", reconcile);
      window.removeEventListener("online", reconcile);
      invalidations.clear();
      safeRemoveChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const allPaymentRows = useMemo(() => (data ?? []) as any[], [data]);
  const { active: rows, history: departedPaymentRows } = useMemo(
    () => partitionSessionPaymentRows(allPaymentRows),
    [allPaymentRows],
  );
  const fee = sessionMeta?.fee_cents ?? undefined;
  const joinedWithoutPayment = useMemo(
    () => (fee ?? 0) > 0
      ? playersWithoutPayment(normalizeJoinedPaymentPlayers(participants ?? []), allPaymentRows, sessionMeta?.host_id ?? null)
      : [],
    [participants, allPaymentRows, sessionMeta?.host_id, fee],
  );

  // Map of receipt_hash -> count, used to flag duplicate uploads in the UI.
  const hashCounts = useMemo(() => buildHashCounts(rows), [rows]);

  const counts = useMemo(() => {
    const c = {
      all: rows.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      blocked: 0,
      suspicious: 0,
      needs_review: 0,
      low_confidence: 0,
      suspicious_qr: 0,
      missing_fields: 0,
      venue: 0,
      uploads: 0,
    };
    for (const r of rows) {
      if (r.status === "pending" || r.status === "reupload_requested") c.pending++;
      else if (r.status === "approved") c.approved++;
      else if (r.status === "rejected") c.rejected++;
      if (r.moderation_status === "blocked" || r.moderation_status === "removed") c.blocked++;
      if (isSuspicious(r, fee, hashCounts)) c.suspicious++;
      if (r.manual_review_status === "needs_review") c.needs_review++;
      const flags = r.receipt_flags ?? null;
      if (flags?.low_confidence) c.low_confidence++;
      if (flags?.looks_ai_generated || flags?.tamper_suspected) c.suspicious_qr++;
      if (Array.isArray(flags?.missing_fields) && flags.missing_fields.length > 0)
        c.missing_fields++;
      if (r.method === "venue") c.venue++;
      if (r.method === "upload") c.uploads++;
    }
    return c;
  }, [rows, fee, hashCounts]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filter === "all") return true;
      if (filter === "pending") return r.status === "pending" || r.status === "reupload_requested";
      if (filter === "approved") return r.status === "approved";
      if (filter === "rejected") return r.status === "rejected";
      if (filter === "blocked")
        return r.moderation_status === "blocked" || r.moderation_status === "removed";
      if (filter === "suspicious") return isSuspicious(r, fee, hashCounts);
      if (filter === "needs_review") return r.manual_review_status === "needs_review";
      if (filter === "low_confidence") return r.receipt_flags?.low_confidence === true;
      if (filter === "suspicious_qr")
        return (
          r.receipt_flags?.looks_ai_generated === true || r.receipt_flags?.tamper_suspected === true
        );
      if (filter === "missing_fields")
        return (
          Array.isArray(r.receipt_flags?.missing_fields) &&
          r.receipt_flags.missing_fields.length > 0
        );
      if (filter === "venue") return r.method === "venue";
      if (filter === "uploads") return r.method === "upload";
      return true;
    });
  }, [rows, filter, fee, hashCounts]);

  async function act(id: string, decision: Decision, reason?: string) {
    const prev = qc.getQueryData<any[]>(queryKey);
    qc.setQueryData<any[]>(queryKey, (rs) =>
      (rs ?? []).map((r) =>
        r.id === id
          ? { ...r, status: decision, rejection_reason: reason ?? r.rejection_reason }
          : r,
      ),
    );
    try {
      await decide({ data: { payment_id: id, decision, reason } });
      const msg =
        decision === "approved"
          ? t("sd.pay.toast.approved")
          : decision === "rejected"
            ? t("sd.pay.toast.rejected")
            : t("sd.pay.toast.reuploadRequested");
      if (decision === "approved") toast.success(msg);
      else toast(msg, { description: reason });
      qc.invalidateQueries({ queryKey });
      qc.invalidateQueries({ queryKey: auditQueryKey });
    } catch (e: any) {
      qc.setQueryData(queryKey, prev);
      toast.error(t("sd.pay.toast.actionFailed"), { description: e?.message });
    }
  }

  async function seedSample() {
    if (!window.confirm(t("sd.pay.demo.confirmCreate"))) return;
    setSeeding(true);
    try {
      await sample({
        data: {
          session_id: sessionId,
          method: demoMethod,
          participant_id: demoParticipant === "__host__" ? undefined : demoParticipant,
        },
      });
      toast.success(`Sample ${demoMethod === "upload" ? "receipt" : "pay-at-venue"} created`);
      setDemoOpen(false);
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSeeding(false);
    }
  }

  async function clearAllDemo() {
    if (!window.confirm(t("sd.pay.demo.confirmRemove"))) return;
    setClearing(true);
    try {
      const res = await clearDemo({ data: { session_id: sessionId } });
      toast.success(`Cleared ${res.removed} demo row${res.removed === 1 ? "" : "s"}`);
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setClearing(false);
    }
  }

  const hasDemo = rows.some((r) => (r.notes ?? "").startsWith("Demo"));

  return (
    <>
      <div className="min-h-screen bg-background pb-16">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border/60 bg-background/80 px-5 py-3 backdrop-blur-xl">
          <BackButton fallbackTo={`/sessions/${sessionId}`} />
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
              {t("sd.pay.eyebrow")}
            </p>
            <h1 className="truncate font-display text-base font-bold text-pearl">
              {sessionMeta?.title ?? t("sd.pay.demo.approveCta")}
            </h1>
          </div>
          <button
            onClick={() => setAuditOpen(true)}
            className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist hover:text-gold"
            aria-label="Audit log"
          >
            <ScrollText className="h-4 w-4" />
          </button>
          <button
            type="button"
            title={t("sd.pay.demo.explainer")}
            aria-label={t("sd.pay.demo.heading")}
            aria-expanded={demoOpen}
            onClick={() => setDemoOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold"
          >
            <DiamondIcon className="h-3 w-3" />
            {t("sd.pay.demo.button")}
            <ChevronDown
              className={`h-3 w-3 transition-transform ${demoOpen ? "rotate-180" : ""}`}
            />
          </button>
        </header>

        <div className="sticky top-[57px] z-10 flex gap-1.5 overflow-x-auto border-b border-border/40 bg-background/70 px-5 py-3 backdrop-blur-xl">
          {(
            [
              ["all", t("sd.pay.filter.all"), counts.all, "mist"],
              ["pending", t("sd.pay.filter.pending"), counts.pending, "gold"],
              ["needs_review", t("sd.pay.chip.needsReview"), counts.needs_review, "destructive"],
              ["low_confidence", t("sd.pay.chip.lowConfidence"), counts.low_confidence, "gold"],
              ["missing_fields", t("sd.pay.chip.missingFields"), counts.missing_fields, "gold"],
              ["suspicious_qr", t("sd.pay.chip.suspiciousQr"), counts.suspicious_qr, "destructive"],
              ["approved", t("sd.pay.filter.approved"), counts.approved, "emerald"],
              ["rejected", t("sd.pay.filter.rejected"), counts.rejected, "destructive"],
              ["blocked", t("sd.pay.filter.blocked"), counts.blocked, "destructive"],
              ["venue", t("sd.pay.method.payAtVenue"), counts.venue, "gold"],
              ["uploads", t("sd.pay.filter.receipts"), counts.uploads, "emerald"],
              ["suspicious", t("sd.pay.filter.suspicious"), counts.suspicious, "destructive"],
            ] as const
          ).map(([key, label, count, tone]) => {
            const active = filter === key;
            const toneCls =
              tone === "gold"
                ? "border-gold/60 bg-gold/15 text-gold"
                : tone === "emerald"
                  ? "border-emerald-core/60 bg-emerald-core/15 text-emerald-glow"
                  : tone === "destructive"
                    ? "border-destructive/50 bg-destructive/10 text-destructive"
                    : "border-border bg-card text-mist";
            return (
              <button
                key={key}
                onClick={() => setFilter(key as FilterTab)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] transition ${
                  active ? toneCls : "border-border/60 bg-card/60 text-mist hover:text-pearl"
                }`}
              >
                {label} · {count}
              </button>
            );
          })}
        </div>

        {hasDemo && (
          <div className="mx-5 mt-4 flex items-center justify-between rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-2">
            <span className="text-[11px] uppercase tracking-[0.2em] text-destructive">
              Demo data present
            </span>
            <button
              onClick={clearAllDemo}
              disabled={clearing}
              className="flex items-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-destructive disabled:opacity-50"
            >
              {clearing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Trash2 className="h-3 w-3" />
              )}
              Clear
            </button>
          </div>
        )}

        <AnimatePresence>
          {demoOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="mx-5 mt-4 space-y-3 rounded-2xl border border-gold/30 bg-gold/5 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
                  Demo payment
                </p>
                <p className="text-xs leading-relaxed text-pearl/80">{t("sd.pay.demo.footnote")}</p>
                <div className="flex gap-2">
                  {(["venue", "upload"] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setDemoMethod(m)}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-[11px] font-bold uppercase tracking-[0.18em] ${
                        demoMethod === m
                          ? "border-gold bg-gold/20 text-gold"
                          : "border-border bg-card text-mist"
                      }`}
                    >
                      {m === "venue" ? (
                        <MapPin className="h-3.5 w-3.5" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      {m === "venue" ? t("sd.pay.method.payAtVenue") : t("sd.pay.table.receipt")}
                    </button>
                  ))}
                </div>
                {participantsLoading ? (
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-[11px] text-mist">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {t("sd.pay.loadingParticipants")}
                  </div>
                ) : (
                  <select
                    value={demoParticipant}
                    onChange={(e) => setDemoParticipant(e.target.value)}
                    className="w-full rounded-xl border border-border bg-card px-3 py-2 text-[12px] text-pearl"
                  >
                    <option value="__host__">Host (me)</option>
                    {((participants as any[]) ?? []).map((p) => {
                      const label =
                        p.profiles?.display_name?.trim() ||
                        p.profiles?.username?.trim() ||
                        `Player ${String(p.user_id).slice(0, 6)}`;
                      return (
                        <option key={p.user_id} value={p.user_id}>
                          {label}
                          {p.profiles ? "" : " · profile incomplete"}
                        </option>
                      );
                    })}
                  </select>
                )}
                <button
                  onClick={seedSample}
                  disabled={seeding}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft disabled:opacity-50"
                >
                  {seeding ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <DiamondIcon className="h-3.5 w-3.5" />
                  )}
                  Create sample
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="space-y-3 px-5 pt-5">
          {isLoading && (
            <div className="space-y-3" aria-label={t("sd.pay.table.loading")}>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="flex items-start gap-3 rounded-2xl border border-border bg-gradient-onyx p-4"
                >
                  <div className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-graphite" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-1/3 animate-pulse rounded bg-graphite" />
                    <div className="h-3 w-2/3 animate-pulse rounded bg-graphite" />
                    <div className="h-16 w-full animate-pulse rounded-xl bg-graphite/70" />
                  </div>
                </div>
              ))}
            </div>
          )}
          {!isLoading && loadFailed && rows.length === 0 && (
            <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-5 text-center">
              <p className="font-display text-sm font-bold text-destructive">
                Couldn't load payments
              </p>
              <p className="mt-1 text-[12px] text-mist">
                {(paymentsError as any)?.message ?? t("sd.pay.err.tryAgain")}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  onClick={() => qc.invalidateQueries({ queryKey })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-pearl"
                >
                  <RefreshCcw className="h-3 w-3" /> Retry
                </button>
                {/* A client on an older build retries into a function id the
                    server no longer serves. Reloading is the only action that
                    works then. */}
                <button
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-pearl"
                >
                  Reload page
                </button>
              </div>
            </div>
          )}
          {!isLoading && !loadFailed && rows.length === 0 && joinedWithoutPayment.length === 0 && (
            <EmptyState onCreate={() => setDemoOpen(true)} />
          )}
          {!isLoading && rows.length > 0 && filtered.length === 0 && (
            <p className="py-12 text-center text-[12px] text-mist">
              No active payments match this filter.
            </p>
          )}
          {!loadFailed && filter === "all" && joinedWithoutPayment.length > 0 && (
            <section
              aria-label={t("sd.pay.table.noSubmission")}
              data-testid="joined-awaiting-payment"
              className="rounded-2xl border border-gold/35 bg-card/70 p-4"
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-pearl">
                    Joined · no payment submitted
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-mist">
                    These players hold a roster place but haven't chosen pay at venue or uploaded a receipt. They are not approved.
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-gold/35 px-2 py-1 text-xs font-semibold text-gold">
                  {joinedWithoutPayment.length}
                </span>
              </div>
              <ul className="divide-y divide-border/60">
                {joinedWithoutPayment.map((player) => {
                  const playerName = player.profiles?.display_name?.trim()
                    || player.profiles?.username?.trim()
                    || t("sd.pay.role.joinedPlayer");
                  return (
                    <li key={player.user_id} className="flex min-h-14 items-center gap-3 py-2">
                      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-emerald-core/30 bg-emerald-core/10 font-semibold text-emerald-glow">
                        {playerName.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-pearl">{playerName}</span>
                      {player.halves_selected != null && player.halves_count != null && (
                        <span
                          data-testid="joined-awaiting-package"
                          className="shrink-0 rounded-full border border-emerald-core/50 bg-emerald-core/15 px-2 py-0.5 text-[10px] font-bold text-emerald-glow"
                          title={`Expected payment: RM ${(((player.amount_cents_snapshot ?? 0)) / 100).toFixed(2)}`}
                        >
                          {packageLabel(
                            player.halves_selected,
                            player.halves_count,
                            player.amount_cents_snapshot ?? 0,
                          )}
                        </span>
                      )}
                      <span className="shrink-0 rounded-full border border-border px-2 py-1 text-[11px] text-mist">
                        Not submitted
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <AnimatePresence initial={false}>
            {filtered.map((p) => (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.18 }}
              >
                <PaymentRow
                  row={p}
                  sessionId={sessionId}
                  sessionTitle={sessionMeta?.title ?? "this session"}
                  publicJoinSlug={sessionMeta?.visibility === "public" ? sessionMeta?.slug : null}
                  fee={fee}
                  hashCounts={hashCounts}
                  currency={sessionMeta?.currency ?? "MYR"}
                  onApprove={() => act(p.id, "approved")}
                  onReject={() => setReject({ id: p.id, mode: "reject" })}
                  onReupload={() => setReject({ id: p.id, mode: "reupload" })}
                  onPreview={() => setPreview(p)}
                  onAnalyze={() => reanalyze(p.id)}
                  onMarkReviewed={() => clearReview(p.id)}
                  analyzing={analyzing === p.id}
                  onOpenThread={() =>
                    setOpenThread({
                      pid: p.user_id,
                      name: p.profiles?.display_name ?? "Player",
                    })
                  }
                  onBlock={() =>
                    setConfirm({
                      kind: "block",
                      user_id: p.user_id,
                      name: p.profiles?.display_name ?? p.profiles?.username ?? "this participant",
                    })
                  }
                  onRemove={() =>
                    setConfirm({
                      kind: "remove",
                      user_id: p.user_id,
                      name: p.profiles?.display_name ?? p.profiles?.username ?? "this participant",
                    })
                  }
                  onReinstate={() =>
                    setConfirm({
                      kind: "reinstate",
                      user_id: p.user_id,
                      name: p.profiles?.display_name ?? p.profiles?.username ?? "this participant",
                    })
                  }
                  onRevokeQr={() =>
                    setConfirm({
                      kind: "revokeQr",
                      user_id: p.user_id,
                      name: p.profiles?.display_name ?? p.profiles?.username ?? "this participant",
                    })
                  }
                  onConfirmVenue={() =>
                    setConfirm({
                      kind: "confirmVenue",
                      user_id: p.user_id,
                      name: p.profiles?.display_name ?? p.profiles?.username ?? "this participant",
                    })
                  }
                  onQuickReupload={(reason) => act(p.id, "reupload_requested", reason)}
                  pendingAction={pendingAction}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {departedPaymentRows.length > 0 && (
          <details className="mx-5 mt-5 rounded-2xl border border-border/70 bg-card/40 px-4 py-3" data-testid="departed-payment-history">
            <summary className="cursor-pointer py-1 text-sm font-semibold text-mist">
              Departed / inactive payment history · {departedPaymentRows.length}
            </summary>
            <p className="my-2 text-xs leading-relaxed text-mist">
              Preserved for audit only. These records are not active payment requests and cannot be approved here.
            </p>
            <ul className="divide-y divide-border/60">
              {departedPaymentRows.map((payment) => (
                <li key={payment.id} className="flex items-center gap-2 py-3 text-xs">
                  <span className="min-w-0 flex-1 truncate text-pearl">
                    {payment.profiles?.display_name?.trim() || payment.profiles?.username?.trim() || t("sd.pay.role.formerPlayer")}
                  </span>
                  <span className="shrink-0 capitalize text-mist">
                    {payment.participant_status === "left" ? "Left" : "Not active"} · {String(payment.status).replaceAll("_", " ")}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}

        {openThread && (
          <PaymentThreadSheet
            sessionId={sessionId}
            participantId={openThread.pid}
            name={openThread.name}
            onClose={() => setOpenThread(null)}
          />
        )}

        {reject && (
          <RejectReasonSheet
            mode={reject.mode}
            onCancel={() => setReject(null)}
            onSubmit={async (reason) => {
              await act(
                reject.id,
                reject.mode === "reject" ? "rejected" : "reupload_requested",
                reason,
              );
              setReject(null);
            }}
          />
        )}

        {preview && (
          <ReceiptPreviewModal
            row={preview}
            fee={fee}
            currency={sessionMeta?.currency ?? "MYR"}
            onClose={() => setPreview(null)}
            onApprove={async () => {
              await act(preview.id, "approved");
              setPreview(null);
            }}
            onReject={() => {
              setReject({ id: preview.id, mode: "reject" });
              setPreview(null);
            }}
          />
        )}

        {confirm && (
          <ModerationConfirmDialog
            kind={confirm.kind}
            name={confirm.name}
            busy={
              pendingAction ===
              `${confirm.user_id}:${
                confirm.kind === "revokeQr"
                  ? "revokeQr"
                  : confirm.kind === "confirmVenue"
                    ? "confirmVenue"
                    : confirm.kind
              }`
            }
            onCancel={() => setConfirm(null)}
            onConfirm={async (reason, notes) => {
              const c = confirm;
              if (c.kind === "revokeQr") {
                await revokeQrFor(c.user_id);
              } else if (c.kind === "confirmVenue") {
                await confirmVenueFor(c.user_id);
              } else {
                await moderateUser(c.user_id, c.kind, reason ?? "", notes);
              }
              setConfirm(null);
            }}
          />
        )}

        {auditOpen && (
          <AuditLogDrawer
            rows={(audit as any[]) ?? []}
            loading={auditLoading}
            onClose={() => setAuditOpen(false)}
          />
        )}
      </div>
    </>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  const { t } = useI18n();
  return (
    <div className="rounded-3xl border border-border bg-gradient-onyx p-6">
      <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">{t("sd.pay.table.noPayments")}</p>
      <h2 className="mt-1 font-display text-lg font-bold text-pearl">{t("sd.pay.table.waiting")}</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-mist">
        Receipts and pay-at-venue claims appear here the moment a participant submits them.
      </p>
      <button
        onClick={onCreate}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft"
      >
        <DiamondIcon className="h-3.5 w-3.5" /> Create sample payment
      </button>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const map: Record<string, { label: string; cls: string }> = {
    pending: { label: t("sd.pay.status.pendingReview"), cls: "border-gold/50 bg-gold/10 text-gold" },
    approved: {
      label: t("sd.pay.status.approved"),
      cls: "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow",
    },
    rejected: {
      label: t("sd.pay.status.rejected"),
      cls: "border-destructive/50 bg-destructive/10 text-destructive",
    },
    reupload_requested: { label: t("sd.pay.status.reupload"), cls: "border-gold/50 bg-gold/10 text-gold" },
    refund_requested: { label: t("sd.pay.status.refundReq"), cls: "border-border bg-card text-mist" },
    refunded: { label: t("sd.pay.status.refunded"), cls: "border-border bg-card text-mist" },
  };
  const m = map[status] ?? { label: status, cls: "border-border bg-card text-mist" };
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] ${m.cls}`}
    >
      {m.label}
    </span>
  );
}

function PaymentRow({
  row,
  sessionId,
  sessionTitle,
  publicJoinSlug,
  fee,
  hashCounts,
  currency,
  onApprove,
  onReject,
  onReupload,
  onPreview,
  onAnalyze,
  onMarkReviewed,
  analyzing,
  onOpenThread,
  onBlock,
  onRemove,
  onReinstate,
  onRevokeQr,
  onConfirmVenue,
  onQuickReupload,
  pendingAction,
}: {
  row: any;
  sessionId: string;
  sessionTitle: string;
  publicJoinSlug?: string | null;
  fee?: number;
  hashCounts?: Map<string, number>;
  currency: string;
  onApprove: () => void;
  onReject: () => void;
  onReupload: () => void;
  onPreview: () => void;
  onAnalyze: () => void;
  onMarkReviewed: () => void;
  analyzing: boolean;
  onOpenThread: () => void;
  onBlock: () => void;
  onRemove: () => void;
  onReinstate: () => void;
  onRevokeQr: () => void;
  onConfirmVenue: () => void;
  onQuickReupload: (reason: string) => void;
  pendingAction: string | null;
}) {
  const { t } = useI18n();
  const profile = row.profiles ?? null;
  const displayName = profile?.display_name?.trim() || profile?.username?.trim() || "";
  const name = displayName || t("sd.pay.playerFallback", { id: String(row.user_id ?? "").slice(0, 6) || "?" });
  const avatarUrl = profile?.avatar_url || null;
  const initial = (displayName || "?")[0]?.toUpperCase() || "?";
  const profileMissing = !profile;
  const isUpload = row.method === "upload";
  const isVenue = row.method === "venue";
  const moderation: "active" | "blocked" | "removed" = (row.moderation_status as any) ?? "active";
  const isModerated = moderation !== "active";
  const suspicious = isSuspicious(row, row.expected_amount_cents ?? fee, hashCounts);
  const amount = row.amount_cents != null ? (row.amount_cents / 100).toFixed(2) : null;
  const isPending = row.status === "pending" || row.status === "reupload_requested";
  const ocr = row.receipt_ocr ?? null;
  const flags = row.receipt_flags ?? null;
  const ocrStatus: string = row.receipt_ocr_status ?? "idle";
  const ocrError: string | null = row.receipt_ocr_error ?? null;
  const isRunning = analyzing || ocrStatus === "running" || ocrStatus === "queued";
  const ocrAmount = ocr?.amount_cents != null ? (ocr.amount_cents / 100).toFixed(2) : null;
  const ocrCurrency = ocr?.currency ?? currency;

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border bg-gradient-onyx p-4 transition ${
        suspicious
          ? "border-destructive/40 shadow-[0_0_0_1px_rgba(239,68,68,0.15)]"
          : "border-border"
      }`}
    >
      {suspicious && (
        <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-destructive/60 to-transparent" />
      )}
      <div className="flex items-start gap-3">
        <button
          onClick={onPreview}
          className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-emerald-core/15 text-[11px] font-bold text-emerald-glow"
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={name}
              className="h-full w-full object-cover"
              onError={(e) => {
                // If avatar URL 404s, fall back to initial without breaking layout
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
          ) : (
            <span role={profileMissing ? "img" : undefined} aria-label={profileMissing ? t("sd.pay.profile.missing") : undefined}>{initial}</span>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-display text-sm font-bold text-pearl">{name}</p>
            <StatusBadge status={row.status} />
            {row.halves_selected != null && row.halves_count != null && (
              <span
                data-testid="split-halves-payment-badge"
                className="shrink-0 rounded-full border border-emerald-core/50 bg-emerald-core/15 px-2 py-0.5 text-[10px] font-bold text-emerald-glow"
                title={`Expected payment: RM ${((row.expected_amount_cents ?? 0) / 100).toFixed(2)}`}
              >
                {row.halves_selected === row.halves_count ? "FULL" : `${row.halves_selected}H`}
                {" · "}RM {((row.expected_amount_cents ?? 0) / 100).toFixed(2)}
              </span>
            )}
            {isModerated && (
              <span
                className={`flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] ${
                  moderation === "blocked"
                    ? "border-destructive/60 bg-destructive/15 text-destructive"
                    : "border-border bg-background text-mist"
                }`}
                title={row.moderation_reason ?? undefined}
              >
                {moderation === "blocked" ? (
                  <Ban className="h-2.5 w-2.5" />
                ) : (
                  <UserX className="h-2.5 w-2.5" />
                )}
                {moderation === "blocked" ? t("sd.pay.filter.blocked") : t("sd.pay.status.removed")}
              </span>
            )}
            {suspicious && (
              <span className="flex items-center gap-1 rounded-full border border-destructive/50 bg-destructive/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-destructive">
                <ShieldAlert className="h-2.5 w-2.5" /> {t("sd.pay.chip.sus")}
              </span>
            )}
            {profileMissing && (
              <span
                title={t("sd.pay.profile.noData")}
                className="rounded-full border border-border bg-card px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-mist"
              >
                {t("sd.pay.profile.noProfileChip")}
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-mist">
            <span className="flex items-center gap-1">
              {isUpload ? <Upload className="h-3 w-3" /> : <MapPin className="h-3 w-3" />}
              {isUpload ? t("sd.pay.table.receipt") : t("sd.pay.method.payAtVenue")}
            </span>
            {amount && (
              <span className="text-emerald-glow">
                {currency} {amount}
              </span>
            )}
            <span>· {formatTime(row.created_at)}</span>
          </div>
          {row.rejection_reason && (
            <p className="mt-1.5 rounded-lg border-l-2 border-destructive/60 bg-destructive/5 px-2 py-1 text-[11px] italic text-destructive/90">
              {row.rejection_reason}
            </p>
          )}
        </div>
        {isUpload && row.receipt_url && (
          <button
            type="button"
            onClick={onPreview}
            className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-card text-emerald-glow transition hover:border-emerald-core/60 hover:shadow-emerald-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-95"
            aria-label={t("sd.pay.aria.viewReceipt")}
          >
            <PrivateReceiptImage
              src={row.receipt_url}
              alt=""
              thumbnail
              bands={false}
              className="h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
          </button>
        )}
      </div>

      {isUpload && (ocr || flags || isRunning || ocrStatus === "failed") && (
        <div className="mt-3 rounded-xl border border-border/60 bg-background/40 p-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.28em] text-gold">
              <DiamondIcon className="h-2.5 w-2.5" /> AI receipt scan
            </p>
            <span
              className={`text-[9px] uppercase tracking-[0.2em] ${
                ocrStatus === "failed"
                  ? "text-destructive"
                  : ocrStatus === "running" || ocrStatus === "queued"
                    ? "text-gold"
                    : "text-mist"
              }`}
              data-testid="ocr-status"
            >
              {ocrStatus === "running"
                ? "Running…"
                : ocrStatus === "queued"
                  ? "Queued"
                  : ocrStatus === "failed"
                    ? "Failed"
                    : row.receipt_analyzed_at
                      ? formatTime(row.receipt_analyzed_at)
                      : "Idle"}
            </span>
          </div>
          {isRunning && !ocr ? (
            <p className="flex items-center gap-1.5 text-[11px] text-mist">
              <Loader2 className="h-3 w-3 animate-spin" /> Analyzing screenshot…
            </p>
          ) : ocr ? (
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {ocrAmount && (
                <span
                  className={`rounded-md border px-2 py-0.5 ${
                    flags?.amount_mismatch
                      ? "border-destructive/50 bg-destructive/10 text-destructive"
                      : "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow"
                  }`}
                >
                  {ocrCurrency} {ocrAmount}
                  {flags?.amount_mismatch && fee != null && (
                    <span className="ml-1 opacity-70">≠ {(fee / 100).toFixed(2)}</span>
                  )}
                </span>
              )}
              {ocr.receiver_name && (
                <span className="rounded-md border border-border bg-card px-2 py-0.5 text-mist">
                  → {ocr.receiver_name}
                </span>
              )}
              {ocr.txn_id && (
                <span className="rounded-md border border-border bg-card px-2 py-0.5 text-mist">
                  #{String(ocr.txn_id).slice(0, 18)}
                </span>
              )}
              {ocr.bank_or_app && (
                <span className="rounded-md border border-border bg-card px-2 py-0.5 text-mist">
                  {ocr.bank_or_app}
                </span>
              )}
              {flags?.looks_ai_generated && (
                <span className="rounded-md border border-destructive/50 bg-destructive/10 px-2 py-0.5 font-bold uppercase tracking-[0.18em] text-destructive">
                  AI-generated?
                </span>
              )}
              {flags?.tamper_suspected && (
                <span className="rounded-md border border-destructive/50 bg-destructive/10 px-2 py-0.5 font-bold uppercase tracking-[0.18em] text-destructive">
                  Tamper?
                </span>
              )}
            </div>
          ) : ocrStatus === "failed" ? (
            <p className="text-[11px] text-destructive">
              {ocrError ?? t("sd.pay.ai.scanFailed")}
            </p>
          ) : (
            <p className="text-[11px] text-mist">{t("sd.pay.table.notAnalyzed")}</p>
          )}
          {flags?.notes && <p className="mt-1.5 text-[10px] italic text-mist/80">{flags.notes}</p>}
        </div>
      )}

      {isUpload && isPending && <QuickReuploadActions flags={flags} onRequest={onQuickReupload} />}

      <div className="mt-3 flex flex-wrap gap-2">
        {isPending && (
          <>
            <button
              onClick={onApprove}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-emerald py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-onyx shadow-emerald-soft transition hover:brightness-110"
            >
              <Check className="h-3.5 w-3.5" /> Approve
            </button>
            <button
              onClick={onReject}
              className="flex items-center justify-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-destructive transition hover:bg-destructive/20"
            >
              <X className="h-3.5 w-3.5" /> Reject
            </button>
            {isUpload && (
              <button
                onClick={onReupload}
                className="flex items-center justify-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-gold transition hover:bg-gold/20"
              >
                <RefreshCcw className="h-3.5 w-3.5" /> Re-upload
              </button>
            )}
          </>
        )}
        {isUpload && row.receipt_url && (
          <button
            onClick={onAnalyze}
            disabled={isRunning}
            className="flex items-center justify-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-gold transition hover:bg-gold/20 disabled:opacity-50"
          >
            {isRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <DiamondIcon className="h-3.5 w-3.5" />
            )}
            {isRunning ? "Scanning…" : ocr ? "Re-scan" : "AI scan"}
          </button>
        )}
        {row.manual_review_status === "needs_review" && (
          <button
            data-testid="mark-reviewed"
            onClick={onMarkReviewed}
            className="flex items-center justify-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <Check className="h-3.5 w-3.5" /> Mark reviewed
          </button>
        )}
        <button
          onClick={onOpenThread}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-mist hover:text-pearl"
        >
          <MessageCircle className="h-3.5 w-3.5" /> Chat
        </button>
        <HostPaymentWhatsAppButton
          sessionId={sessionId}
          participantUserId={row.user_id}
          playerName={name}
          sessionTitle={sessionTitle}
          publicJoinSlug={publicJoinSlug}
          onOpenThread={onOpenThread}
        />
      </div>

      <div className="mt-2 flex flex-wrap gap-2 border-t border-border/40 pt-2.5">
        <p className="w-full text-[9px] font-bold uppercase tracking-[0.28em] text-mist">
          Moderation
        </p>
        {isVenue && row.status === "pending" && (
          <button
            onClick={onConfirmVenue}
            disabled={pendingAction === `${row.user_id}:confirmVenue`}
            className="flex items-center justify-center gap-1.5 rounded-full border border-emerald-core/50 bg-emerald-core/15 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow transition hover:bg-emerald-core/25 disabled:opacity-60"
          >
            {pendingAction === `${row.user_id}:confirmVenue` ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            Confirm venue
          </button>
        )}
        {moderation === "active" ? (
          <>
            <button
              onClick={onRevokeQr}
              disabled={pendingAction === `${row.user_id}:revokeQr`}
              className="flex items-center justify-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-gold transition hover:bg-gold/20 disabled:opacity-60"
            >
              {pendingAction === `${row.user_id}:revokeQr` ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <QrCode className="h-3.5 w-3.5" />
              )}
              Revoke QR
            </button>
            <button
              onClick={onRemove}
              disabled={pendingAction === `${row.user_id}:remove`}
              className="flex items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-mist transition hover:text-pearl disabled:opacity-60"
            >
              {pendingAction === `${row.user_id}:remove` ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UserX className="h-3.5 w-3.5" />
              )}
              Remove
            </button>
            <button
              onClick={onBlock}
              disabled={pendingAction === `${row.user_id}:block`}
              className="flex items-center justify-center gap-1.5 rounded-full border border-destructive/50 bg-destructive/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-destructive transition hover:bg-destructive/20 disabled:opacity-60"
            >
              {pendingAction === `${row.user_id}:block` ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Ban className="h-3.5 w-3.5" />
              )}
              Block
            </button>
          </>
        ) : (
          <button
            onClick={onReinstate}
            disabled={pendingAction === `${row.user_id}:reinstate`}
            className="flex items-center justify-center gap-1.5 rounded-full border border-emerald-core/50 bg-emerald-core/15 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow transition hover:bg-emerald-core/25 disabled:opacity-60"
          >
            {pendingAction === `${row.user_id}:reinstate` ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            Reinstate access
          </button>
        )}
      </div>

      {(row.moderated_at || row.moderation_reason) && (
        <div className="mt-2 rounded-xl border border-border/40 bg-background/40 p-2.5">
          <p className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.28em] text-mist">
            <ScrollText className="h-2.5 w-2.5" /> Moderation activity
          </p>
          <p className="mt-1 text-[11px] text-pearl">
            <span className="font-semibold">{t("sd.pay.table.host")}</span>
            {moderation === "blocked"
              ? " blocked access"
              : moderation === "removed"
                ? " removed access"
                : " reinstated access"}
            {row.moderated_at && (
              <span className="text-mist"> · {formatTime(row.moderated_at)}</span>
            )}
          </p>
          {row.moderation_reason && (
            <p className="mt-1 whitespace-pre-wrap rounded-lg border-l-2 border-mist/30 bg-background/60 px-2 py-1 text-[11px] italic text-mist">
              {row.moderation_reason}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Per-field quick re-upload actions surfaced when an upload was flagged as
 * low-confidence, missing critical fields, or suspicious (AI/tamper). One
 * tap sends a pre-written, specific re-upload request to the participant.
 */
function QuickReuploadActions({
  flags,
  onRequest,
}: {
  flags: any;
  onRequest: (reason: string) => void;
}) {
  const { t } = useI18n();
  const missing: string[] = Array.isArray(flags?.missing_fields) ? flags.missing_fields : [];
  const lowConfidence = flags?.low_confidence === true;
  const suspiciousQr = flags?.looks_ai_generated === true || flags?.tamper_suspected === true;
  const amountMismatch = flags?.amount_mismatch === true;

  const actions: Array<{ key: string; label: string; reason: string }> = [];
  if (missing.includes("amount") || amountMismatch) {
    actions.push({
      key: "amount",
      label: t("sd.pay.reupload.amountLabel"),
      reason: t("sd.pay.reupload.amountReason"),
    });
  }
  if (missing.includes("receiver")) {
    actions.push({
      key: "receiver",
      label: t("sd.pay.reupload.receiverLabel"),
      reason: t("sd.pay.reupload.receiverReason"),
    });
  }
  if (missing.includes("txn_id")) {
    actions.push({
      key: "txn_id",
      label: t("sd.pay.reupload.txnLabel"),
      reason: t("sd.pay.reupload.txnReason"),
    });
  }
  if (suspiciousQr) {
    actions.push({
      key: "qr",
      label: t("sd.pay.reupload.originalLabel"),
      reason: t("sd.pay.reupload.originalReason"),
    });
  }
  if (lowConfidence && actions.length === 0) {
    actions.push({
      key: "clearer",
      label: t("sd.pay.reupload.sharperLabel"),
      reason: t("sd.pay.reupload.sharperReason"),
    });
  }

  if (actions.length === 0) return null;

  return (
    <div className="mt-3 rounded-xl border border-gold/30 bg-gold/5 p-2.5">
      <p className="mb-1.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.28em] text-gold">
        <RefreshCcw className="h-2.5 w-2.5" /> {t("sd.pay.reupload.quickTitle")}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {actions.map((a) => (
          <button
            key={a.key}
            onClick={() => onRequest(a.reason)}
            className="rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-gold transition hover:bg-gold/20"
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function RejectReasonSheet({
  mode,
  onCancel,
  onSubmit,
}: {
  mode: "reject" | "reupload";
  onCancel: () => void;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const reason = (picked ?? custom).trim();
  const valid = reason.length >= 3;
  const title = mode === "reject" ? t("sd.pay.reject.titleReject") : t("sd.pay.reject.titleReupload");
  const cta = mode === "reject" ? t("sd.pay.reject.ctaReject") : t("sd.pay.reject.ctaReupload");

  async function go() {
    if (!valid) return;
    setBusy(true);
    try {
      await onSubmit(reason);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center">
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="w-full max-w-md rounded-t-3xl border-t border-border bg-card p-5 sm:rounded-3xl sm:border"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
              Reason required
            </p>
            <h3 className="mt-0.5 font-display text-lg font-bold text-pearl">{title}</h3>
          </div>
          <button
            onClick={onCancel}
            aria-label={t("sd.pay.aria.closeRejectDialog")}
            className="grid h-8 w-8 place-items-center rounded-full bg-background text-mist"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <p className="mb-3 text-[12px] leading-relaxed text-mist">
          {t("sd.pay.reject.notice")}
        </p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {REJECT_REASON_KEYS.map((rk) => (
            <button
              key={rk}
              onClick={() => {
                setPicked(t(rk));
                setCustom("");
              }}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                picked === t(rk)
                  ? "border-destructive bg-destructive/15 text-destructive"
                  : "border-border bg-background text-mist hover:text-pearl"
              }`}
            >
              {t(rk)}
            </button>
          ))}
        </div>
        <textarea
          value={custom}
          onChange={(e) => {
            setCustom(e.target.value);
            setPicked(null);
          }}
          placeholder={t("sd.pay.reject.customPlaceholder")}
          maxLength={300}
          rows={3}
          className="w-full resize-none rounded-2xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-destructive focus:outline-none"
        />
        <div className="mt-4 flex gap-2">
          <button
            onClick={onCancel}
            className="flex-1 rounded-full border border-border bg-background py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
          >
            Cancel
          </button>
          <button
            onClick={go}
            disabled={!valid || busy}
            className={`flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] transition ${
              mode === "reject"
                ? "bg-destructive/90 text-pearl shadow-[0_8px_30px_-12px_rgba(239,68,68,0.6)]"
                : "bg-gradient-emerald text-onyx shadow-emerald-soft"
            } disabled:opacity-50`}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {cta}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function ReceiptPreviewModal({
  row,
  fee,
  currency,
  onClose,
  onApprove,
  onReject,
}: {
  row: any;
  fee?: number;
  currency: string;
  onClose: () => void;
  onApprove: () => Promise<void> | void;
  onReject: () => void;
}) {
  const { t } = useI18n();
  const [zoom, setZoom] = useState(1);
  const name = row.profiles?.display_name ?? "Player";
  const suspicious = isSuspicious(row, fee);
  const amount = row.amount_cents != null ? (row.amount_cents / 100).toFixed(2) : null;
  const isPending = row.status === "pending" || row.status === "reupload_requested";

  return (
    <div className="fixed inset-0 z-[120] flex flex-col bg-black/90 backdrop-blur-md">
      <header className="flex items-center justify-between border-b border-white/10 px-5 py-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">{t("sd.pay.table.receipt")}</p>
          <h3 className="font-display text-base font-bold text-pearl">{name}</h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
            aria-label={t("sd.pay.aria.zoomOut")}
            className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-pearl transition hover:bg-white/20 active:scale-95"
          >
            <ZoomOut className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
            aria-label={t("sd.pay.aria.zoomIn")}
            className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-pearl transition hover:bg-white/20 active:scale-95"
          >
            <ZoomIn className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("sd.pay.aria.closeThread")}
            className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-pearl transition hover:bg-white/20 active:scale-95"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-auto p-4">
        {row.method === "upload" && row.receipt_url ? (
          <div className="grid min-h-full place-items-center">
            <PrivateReceiptImage
              src={row.receipt_url}
              alt={t("sd.pay.table.receipt")}
              className="max-h-[70vh] origin-center rounded-2xl shadow-2xl"
              imgClassName="max-h-[70vh] rounded-2xl"
            />
          </div>
        ) : (
          <div className="grid h-full place-items-center text-mist">
            <div className="text-center">
              <MapPin className="mx-auto h-8 w-8 text-gold" />
              <p className="mt-3 text-[13px]">{t("sd.pay.table.payAtVenueClaim")}</p>
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-white/10 bg-black/60 p-4">
        <div className="mb-3 grid grid-cols-3 gap-2 text-[10px] uppercase tracking-[0.2em] text-mist">
          <div>
            <p className="text-mist">{t("sd.pay.table.amount")}</p>
            <p className="mt-0.5 font-display text-sm text-pearl">
              {amount ? `${currency} ${amount}` : "—"}
            </p>
          </div>
          <div>
            <p className="text-mist">{t("sd.pay.table.submitted")}</p>
            <p className="mt-0.5 text-[11px] text-pearl">{formatTime(row.created_at)}</p>
          </div>
          <div>
            <p className="text-mist">{t("sd.pay.table.status")}</p>
            <div className="mt-0.5">
              <StatusBadge status={row.status} />
            </div>
          </div>
        </div>
        {suspicious && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 text-destructive" />
            <p className="text-[11px] leading-relaxed text-destructive">
              Flagged as suspicious — amount or proof did not match expected values. Review
              carefully.
            </p>
          </div>
        )}
        {isPending && (
          <div className="flex gap-2">
            <button
              onClick={onApprove}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft"
            >
              <Check className="h-3.5 w-3.5" /> Approve
            </button>
            <button
              onClick={onReject}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-destructive"
            >
              <X className="h-3.5 w-3.5" /> Reject
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function AuditLogDrawer({
  rows,
  loading,
  onClose,
}: {
  rows: any[];
  loading?: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-[115] flex justify-end bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        className="flex h-full w-full max-w-sm flex-col border-l border-border bg-card"
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">{t("sd.pay.table.auditLog")}</p>
            <h3 className="font-display text-base font-bold text-pearl">{t("sd.pay.table.moderationHistory")}</h3>
          </div>
          <button
            onClick={onClose}
            aria-label={t("sd.pay.aria.closeDialog")}
            className="grid h-8 w-8 place-items-center rounded-full bg-background text-mist"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>
        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {loading && rows.length === 0 && (
            <div className="space-y-2" aria-label={t("sd.pay.audit.loading")}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-16 w-full animate-pulse rounded-xl bg-graphite/70" />
              ))}
            </div>
          )}
          {!loading && rows.length === 0 && (
            <p className="py-8 text-center text-[12px] text-mist">{t("sd.pay.table.noActions")}</p>
          )}
          {rows.map((r) => {
            const tone =
              r.action === "approved"
                ? "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow"
                : r.action === "rejected"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : "border-gold/40 bg-gold/10 text-gold";
            const target =
              r.payment?.profiles?.display_name ?? r.payment?.profiles?.username ?? "Participant";
            const actor = r.actor?.display_name ?? r.actor?.username ?? t("sd.pay.table.host");
            return (
              <div key={r.id} className="rounded-xl border border-border bg-background p-3">
                <div className="flex items-center justify-between">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] ${tone}`}
                  >
                    {r.action.replace("_", " ")}
                  </span>
                  <span className="text-[10px] uppercase tracking-[0.2em] text-mist">
                    {formatTime(r.created_at)}
                  </span>
                </div>
                <p className="mt-2 text-[12px] text-pearl">
                  <span className="text-mist">{actor}</span> → {target}
                </p>
                {r.reason && <p className="mt-1 text-[11px] italic text-mist">"{r.reason}"</p>}
              </div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}

function PaymentThreadSheet({
  sessionId,
  participantId,
  name,
  onClose,
}: {
  sessionId: string;
  participantId: string;
  name: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const list = useServerFn(listPaymentMessages);
  const send = useServerFn(sendPaymentMessage);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; body: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();

  const QUICK = [
    t("sd.pay.quick.presetApproved"),
    t("sd.pay.quick.presetClearer"),
    t("sd.pay.quick.presetAmountMismatch"),
    t("sd.pay.quick.presetSeeYou"),
  ];

  const { data: msgs } = useQuery({
    queryKey: ["payment-thread", sessionId, participantId],
    queryFn: () => list({ data: { session_id: sessionId, participant_id: participantId } }),
    refetchInterval: 5_000,
  });

  async function submit(textOverride?: string) {
    const value = (textOverride ?? body).trim();
    if (!value) return;
    setBusy(true);
    try {
      await send({
        data: {
          session_id: sessionId,
          participant_id: participantId,
          body: value,
          reply_to: replyTo?.id,
        },
      });
      setBody("");
      setReplyTo(null);
      qc.invalidateQueries({
        queryKey: ["payment-thread", sessionId, participantId],
      });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadAndSend(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Images only");
      return;
    }
    setBusy(true);
    try {
      const ext = file.name.split(".").pop() ?? "jpg";
      const path = `${sessionId}/${participantId}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage
        .from("chat-media")
        .upload(path, file, { contentType: file.type });
      if (up.error) throw up.error;
      const { data: signed } = await supabase.storage
        .from("chat-media")
        .createSignedUrl(path, 60 * 60);
      if (!signed?.signedUrl) throw new Error(t("sd.pay.toast.signUploadFailed"));
      await send({
        data: {
          session_id: sessionId,
          participant_id: participantId,
          media_url: signed.signedUrl,
          kind: "image",
          reply_to: replyTo?.id,
        },
      });
      setReplyTo(null);
      qc.invalidateQueries({
        queryKey: ["payment-thread", sessionId, participantId],
      });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  const byId = new Map<string, any>(((msgs as any[]) ?? []).map((m) => [m.id, m]));

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ y: 50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="flex h-[85vh] w-full max-w-md flex-col rounded-t-3xl border-t border-border bg-card sm:h-[75vh] sm:rounded-3xl sm:border"
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
              Payment thread
            </p>
            <h3 className="font-display text-base font-bold text-pearl">{name}</h3>
          </div>
          <button
            onClick={onClose}
            aria-label={t("sd.pay.aria.closeDialog")}
            className="grid h-8 w-8 place-items-center rounded-full bg-background text-mist"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {((msgs as any[]) ?? []).length === 0 && (
            <p className="py-8 text-center text-[12px] text-mist">
              No messages yet. Use a quick reply below to start.
            </p>
          )}
          {((msgs as any[]) ?? []).map((m) => {
            const parent = m.reply_to ? byId.get(m.reply_to) : null;
            return (
              <div
                key={m.id}
                className="rounded-2xl border border-border bg-background p-3 text-sm text-pearl"
              >
                <div className="flex items-center justify-between">
                  <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
                    {new Date(m.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: true,
                    })}
                  </p>
                  <button
                    onClick={() => setReplyTo({ id: m.id, body: m.body ?? "Image" })}
                    className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
                  >
                    Reply
                  </button>
                </div>
                {parent && (
                  <div className="mt-1 rounded-lg border-l-2 border-emerald-core/60 bg-black/30 px-2 py-1 text-[11px] italic text-mist">
                    {parent.body ?? "Image"}
                  </div>
                )}
                {m.kind === "image" && m.media_url && (
                  <img
                    src={m.media_url}
                    alt="Attachment"
                    className="mt-2 max-h-60 w-full rounded-xl object-cover"
                  />
                )}
                {m.body && <p className="mt-1">{m.body}</p>}
              </div>
            );
          })}
        </div>

        <div className="border-t border-border px-4 pt-2">
          <div className="flex gap-1.5 overflow-x-auto pb-2">
            {QUICK.map((q) => (
              <button
                key={q}
                onClick={() => submit(q)}
                className="shrink-0 rounded-full border border-border bg-background px-3 py-1.5 text-[11px] text-mist hover:border-emerald-core/40 hover:text-emerald-glow"
              >
                {q}
              </button>
            ))}
          </div>

          {replyTo && (
            <div className="mb-2 flex items-center gap-2 rounded-xl border-l-2 border-emerald-core bg-background px-3 py-1.5">
              <p className="flex-1 truncate text-[11px] italic text-mist">
                {t("sd.pay.thread.replying", { body: replyTo.body })}
              </p>
              <button
                onClick={() => setReplyTo(null)}
                className="text-mist"
                aria-label={t("sd.pay.aria.cancelReply")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex gap-2 pb-4">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadAndSend(f);
                e.currentTarget.value = "";
              }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-background text-mist disabled:opacity-50"
              aria-label={t("sd.pay.aria.attachImage")}
            >
              <ImageIcon className="h-4 w-4" />
            </button>
            <input
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={t("sd.pay.thread.messagePlaceholder")}
              className="flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
            />
            <button
              onClick={() => submit()}
              disabled={busy || !body.trim()}
              className="grid h-10 w-10 place-items-center rounded-full bg-gradient-emerald text-onyx shadow-emerald-soft disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

const MOD_REASON_KEYS: Record<"block" | "remove" | "reinstate", string[]> = {
  block: ["sd.pay.reason.fraud", "sd.pay.reason.disruptive", "sd.pay.reason.banned", "sd.pay.reason.rules"],
  remove: ["sd.pay.reason.noShow", "sd.pay.reason.waitlist", "sd.pay.reason.withdrawal", "sd.pay.reason.duplicate"],
  reinstate: ["sd.pay.reason.issueResolved", "sd.pay.reason.mistaken", "sd.pay.reason.paymentConfirmed", "sd.pay.reason.apology"],
};

function ModerationConfirmDialog({
  kind,
  name,
  busy,
  onCancel,
  onConfirm,
}: {
  kind: "block" | "remove" | "reinstate" | "revokeQr" | "confirmVenue";
  name: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (reason?: string, notes?: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const requiresReason = kind === "block" || kind === "remove" || kind === "reinstate";
  const [picked, setPicked] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [notes, setNotes] = useState("");

  const reason = (picked ?? custom).trim();
  const valid = !requiresReason || reason.length >= 3;

  const meta: Record<
    string,
    {
      eyebrow: string;
      title: string;
      body: string;
      cta: string;
      tone: "destructive" | "gold" | "emerald";
    }
  > = {
    block: {
      eyebrow: t("sd.pay.mod.blockEyebrow"),
      title: t("sd.pay.mod.blockTitle", { name }),
      body: t("sd.pay.mod.blockBody"),
      cta: t("sd.pay.mod.confirmBlock"),
      tone: "destructive",
    },
    remove: {
      eyebrow: t("sd.pay.mod.removeEyebrow"),
      title: t("sd.pay.mod.removeTitle", { name }),
      body: t("sd.pay.mod.removeBody"),
      cta: t("sd.pay.mod.confirmRemove"),
      tone: "destructive",
    },
    reinstate: {
      eyebrow: t("sd.pay.mod.reinstateEyebrow"),
      title: t("sd.pay.mod.reinstateTitle", { name }),
      body: t("sd.pay.mod.reinstateBody"),
      cta: t("sd.pay.mod.confirmReinstate"),
      tone: "emerald",
    },
    revokeQr: {
      eyebrow: t("sd.pay.mod.revokeQrEyebrow"),
      title: t("sd.pay.mod.revokeQrTitle", { name }),
      body: t("sd.pay.mod.revokeQrBody"),
      cta: t("sd.pay.mod.revokeQrCta"),
      tone: "gold",
    },
    confirmVenue: {
      eyebrow: t("sd.pay.venue.eyebrow"),
      title: t("sd.pay.venue.title", { name }),
      body: t("sd.pay.venue.body"),
      cta: t("sd.pay.venue.cta"),
      tone: "emerald",
    },
  };
  const m = meta[kind];

  const ctaCls =
    m.tone === "destructive"
      ? "bg-destructive/90 text-pearl shadow-[0_8px_30px_-12px_rgba(239,68,68,0.6)]"
      : m.tone === "gold"
        ? "bg-gold text-onyx shadow-[0_8px_30px_-12px_rgba(212,175,55,0.6)]"
        : "bg-gradient-emerald text-onyx shadow-emerald-soft";

  async function go() {
    if (!valid || busy) return;
    if (requiresReason) {
      await onConfirm(reason, notes.trim() || undefined);
    } else {
      await onConfirm();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal
      className="fixed inset-0 z-[125] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
      onClick={busy ? undefined : onCancel}
    >
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border-t border-border bg-card p-5 sm:rounded-3xl sm:border"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <p
              className={`text-[10px] font-bold uppercase tracking-[0.3em] ${m.tone === "destructive" ? "text-destructive" : m.tone === "gold" ? "text-gold" : "text-emerald-glow"}`}
            >
              {m.eyebrow}
            </p>
            <h3 className="mt-0.5 font-display text-lg font-bold text-pearl">{m.title}</h3>
          </div>
          <button
            onClick={onCancel}
            disabled={busy}
            className="grid h-8 w-8 place-items-center rounded-full bg-background text-mist disabled:opacity-50"
            aria-label={t("sd.pay.aria.cancel")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-4 text-[12px] leading-relaxed text-mist">{m.body}</p>

        {requiresReason && (
          <>
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.28em] text-mist/80">
              {t("sd.pay.mod.reasonLabel")} <span className="text-destructive">*</span>
            </p>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {MOD_REASON_KEYS[kind as "block" | "remove" | "reinstate"].map((rk) => (
                <button
                  key={rk}
                  onClick={() => {
                    setPicked(t(rk));
                    setCustom("");
                  }}
                  disabled={busy}
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                    picked === t(rk)
                      ? m.tone === "destructive"
                        ? "border-destructive bg-destructive/15 text-destructive"
                        : m.tone === "gold"
                          ? "border-gold bg-gold/15 text-gold"
                          : "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                      : "border-border bg-background text-mist hover:text-pearl"
                  }`}
                >
                  {t(rk)}
                </button>
              ))}
            </div>
            <textarea
              value={custom}
              onChange={(e) => {
                setCustom(e.target.value);
                setPicked(null);
              }}
              placeholder={t("sd.pay.reject.customPlaceholder")}
              maxLength={200}
              rows={2}
              disabled={busy}
              className="w-full resize-none rounded-2xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-pearl/40 focus:outline-none"
            />
            <p className="mb-1.5 mt-3 text-[10px] font-bold uppercase tracking-[0.28em] text-mist/80">
              {t("sd.pay.mod.notesLabel")}{" "}
              <span className="text-mist normal-case tracking-normal font-normal">
                {t("sd.pay.mod.optional")}
              </span>
            </p>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("sd.pay.mod.internalNote")}
              maxLength={400}
              rows={2}
              disabled={busy}
              className="w-full resize-none rounded-2xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-pearl/40 focus:outline-none"
            />
          </>
        )}

        <div className="mt-4 flex gap-2">
          <button
            onClick={onCancel}
            disabled={busy}
            className="flex-1 rounded-full border border-border bg-background py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-mist disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={go}
            disabled={!valid || busy}
            className={`flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] transition ${ctaCls} disabled:opacity-50`}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {m.cta}
          </button>
        </div>
      </motion.div>
    </div>
  );
          }
