/**
 * PaymentAttemptAudit — unified audit timeline for a single payment-proof
 * attempt. Shows QR decode steps, OCR start/finish + confidence, AI / tamper /
 * duplicate flags, and the host's approve / reject / re-upload decision with
 * reason. Visible to both the host of the session and the participant who
 * owns the payment row.
 */
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  ShieldAlert,
  ScanLine,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Copy,
  Loader2,
} from "lucide-react";
import { getPaymentAttemptAudit } from "@/lib/payments-flow.functions";
import { logQueryError } from "@/lib/query-logger";

type Entry = {
  id: string;
  at: string;
  source: "event" | "decision";
  kind: string;
  severity: "info" | "warn" | "error";
  title: string;
  detail: string | null;
  meta?: Record<string, any> | null;
};

const KIND_LABELS: Record<string, { title: string; tone: Entry["severity"] }> = {
  qr_decoded: { title: "Payment QR decoded", tone: "info" },
  qr_rejected: { title: "Payment QR rejected", tone: "warn" },
  ocr_started: { title: "AI scan started", tone: "info" },
  ocr_done: { title: "AI scan complete", tone: "info" },
  ocr_failed: { title: "AI scan failed", tone: "error" },
  amount_mismatch: { title: "Amount mismatch", tone: "warn" },
  ai_flag: { title: "Possible AI-generated image", tone: "warn" },
  tamper_flag: { title: "Possible tampering", tone: "warn" },
  duplicate_hash: { title: "Duplicate receipt detected", tone: "warn" },
  low_confidence: { title: "Low OCR confidence", tone: "warn" },
  verification_enabled: { title: "Verification enabled", tone: "info" },
  verification_disabled: { title: "Verification disabled", tone: "info" },
};

const DECISION_LABELS: Record<string, { title: string; tone: Entry["severity"] }> = {
  approved: { title: "Host approved payment", tone: "info" },
  rejected: { title: "Host rejected payment", tone: "error" },
  reupload_requested: { title: "Host requested re-upload", tone: "warn" },
  refund_requested: { title: "Refund requested", tone: "info" },
  refunded: { title: "Refund issued", tone: "info" },
};

function toneClasses(tone: Entry["severity"]) {
  switch (tone) {
    case "error":
      return "border-rose-500/40 bg-rose-500/10 text-rose-300";
    case "warn":
      return "border-amber-500/40 bg-amber-500/10 text-amber-300";
    default:
      return "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow";
  }
}

function iconFor(kind: string) {
  if (kind.startsWith("qr_")) return ScanLine;
  if (kind === "ocr_done") return Sparkles;
  if (kind === "ocr_started") return Loader2;
  if (kind === "ocr_failed") return XCircle;
  if (kind === "approved") return CheckCircle2;
  if (kind === "rejected") return XCircle;
  if (kind === "reupload_requested") return RefreshCw;
  if (kind === "duplicate_hash") return Copy;
  if (kind === "ai_flag" || kind === "tamper_flag") return ShieldAlert;
  if (kind === "amount_mismatch" || kind === "low_confidence") return AlertTriangle;
  return ShieldCheck;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return new Date(iso).toLocaleString();
}

function buildEntries(
  events: any[],
  decisions: any[],
): Entry[] {
  const fromEvents: Entry[] = (events ?? []).map((e) => {
    const meta = (KIND_LABELS[e.kind] ?? {
      title: e.kind.replace(/_/g, " "),
      tone: e.severity as Entry["severity"],
    });
    return {
      id: `e_${e.id}`,
      at: e.created_at,
      source: "event",
      kind: e.kind,
      severity: (e.severity ?? meta.tone) as Entry["severity"],
      title: meta.title,
      detail: e.message ?? null,
      meta: e.metadata ?? null,
    };
  });
  const fromDecisions: Entry[] = (decisions ?? []).map((d) => {
    const meta = DECISION_LABELS[d.action] ?? {
      title: `Host ${String(d.action).replace(/_/g, " ")}`,
      tone: "info" as Entry["severity"],
    };
    return {
      id: `d_${d.id}`,
      at: d.created_at,
      source: "decision",
      kind: d.action,
      severity: meta.tone,
      title: meta.title,
      detail: d.reason ?? null,
      meta: { previous_status: d.previous_status, new_status: d.new_status },
    };
  });
  return [...fromEvents, ...fromDecisions].sort(
    (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime(),
  );
}

export function PaymentAttemptAudit({ paymentId }: { paymentId: string }) {
  const [open, setOpen] = useState(false);
  const fetchFn = useServerFn(getPaymentAttemptAudit);
  const queryKey = ["payment-attempt-audit", paymentId];
  const { data, isLoading, error, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchFn({ data: { payment_id: paymentId } }),
    enabled: open,
    refetchInterval: open ? 8000 : false,
    meta: {
      onError: (err: unknown) =>
        logQueryError(queryKey, err, { source: "payment-attempt-audit" }),
    },
  });

  const entries = data ? buildEntries((data as any).events, (data as any).decisions) : [];
  const confidence =
    (data as any)?.payment?.flags?.confidence ??
    entries
      .slice()
      .reverse()
      .find((e) => e.kind === "ocr_done")?.meta?.confidence ??
    null;

  return (
    <div className="rounded-3xl border border-border bg-gradient-onyx/60 p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-left"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-gold" />
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-pearl">
            Verification audit
          </p>
          {confidence != null && (
            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-mist">
              confidence {Number(confidence).toFixed(2)}
            </span>
          )}
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-mist" />
        ) : (
          <ChevronDown className="h-4 w-4 text-mist" />
        )}
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="audit-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="mt-3 space-y-2">
              {isLoading && (
                <div className="flex items-center gap-2 text-[12px] text-mist">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading audit trail…
                </div>
              )}
              {error && (
                <div className="flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-300">
                  <span>{(error as any)?.message ?? "Couldn't load audit"}</span>
                  <button
                    type="button"
                    onClick={() => refetch()}
                    className="rounded-md border border-rose-500/40 px-2 py-0.5 text-[11px] font-semibold"
                  >
                    Retry
                  </button>
                </div>
              )}
              {!isLoading && !error && entries.length === 0 && (
                <p className="text-[12px] text-mist">
                  No verification events recorded yet. They'll appear here as
                  the AI scan and host review progress.
                </p>
              )}
              <ol className="space-y-2">
                {entries.map((e) => {
                  const Icon = iconFor(e.kind);
                  return (
                    <li
                      key={e.id}
                      className={`flex gap-2 rounded-xl border px-3 py-2 ${toneClasses(e.severity)}`}
                    >
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${e.kind === "ocr_started" ? "animate-spin" : ""}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[12px] font-semibold text-pearl">
                            {e.title}
                          </p>
                          <span className="text-[10px] text-mist">
                            {timeAgo(e.at)}
                          </span>
                        </div>
                        {e.detail && (
                          <p className="mt-0.5 text-[11px] leading-snug text-mist">
                            {e.detail}
                          </p>
                        )}
                        {e.meta && e.kind === "ocr_done" && (
                          <p className="mt-1 text-[10px] text-mist/80">
                            Fields:{" "}
                            {Array.isArray(e.meta.fields_extracted)
                              ? e.meta.fields_extracted.join(", ") || "—"
                              : "—"}
                          </p>
                        )}
                        {e.meta && e.kind === "amount_mismatch" && (
                          <p className="mt-1 text-[10px] text-mist/80">
                            Extracted {e.meta.extracted ?? "?"} ¢ · expected{" "}
                            {e.meta.expected ?? "?"} ¢
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
