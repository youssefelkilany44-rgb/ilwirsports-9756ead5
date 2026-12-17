/**
 * CinematicPaymentStage — luxury two-card payment selector with
 * drag-and-drop receipt upload and pay-at-venue option. Consumes the
 * existing payments-flow server functions.
 */
import { imageContentType } from "@/lib/media-validation";
import { useI18n } from "@/lib/i18n";
import { shouldShowHostPaymentQr } from "@/lib/payment-qr-visibility";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Upload,
  MapPin,
  Loader2,
  CheckCircle2,
  Image as ImageIcon,
  X,
  Receipt,
  ShieldCheck,
  Undo2,
  AlertTriangle,
  RefreshCw,
  XCircle,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { currentUserId } from "@/lib/current-user";
import { useUserId } from "@/hooks/use-user-id";
import {
  choosePayAtVenue,
  decidePayment,
  getMyPayment,
  requestRefund,
  submitReceipt,
} from "@/lib/payments-flow.functions";
import {
  ALLOWED_IMAGE_LABEL,
  describeImageRejection,
  sha256OfFile,
} from "@/lib/payment-image-utils";
import { UploadGuidanceCard } from "@/components/sessions/UploadGuidanceCard";
import { ReuploadChecklist, deriveMissingFields } from "@/components/sessions/ReuploadChecklist";
import { PrivateReceiptImage } from "@/components/sessions/PrivateReceiptImage";
import { PaymentAttemptAudit } from "@/components/sessions/PaymentAttemptAudit";
import { reportScanAnalytics, inferImageSource } from "@/lib/scan-analytics";
import { mayChangeUnsettledPayment, shouldOfferPaymentChoices } from "@/lib/payment-rechoice";

type Props = {
  sessionId: string;
  feeLabel: string;
  /** A102 opt-in only: the player's selected package, e.g. 2H. The QR stays the same. */
  splitHalvesPackageLabel?: string | null;
  onDone?: () => void;
  /** On a fresh booking/payment dialog, show both choices despite an old pending claim. */
  allowPendingRechoice?: boolean;
  /** When true, show host-only Reject sheet instead of participant Refund. */
  hostMode?: boolean;
  /** Required for hostMode: payment row id to act on. */
  paymentId?: string;
  /**
   * DuitNow QR uploaded by the host. Shown to every joined player for the
   * whole time they owe money - it used to render only inside the "upload"
   * branch, so a player had to guess that the pay-me code was behind a button
   * labelled "Upload receipt".
   */
  paymentQrUrl?: string | null;
};

type Stage = "idle" | "upload" | "venue" | "submitting" | "done";

const TIMELINE: Array<{ key: string; labelKey: string; icon: any }> = [
  { key: "submitted", labelKey: "cps.status.submitted", icon: Receipt },
  { key: "approved", labelKey: "cps.status.approved", icon: ShieldCheck },
  { key: "refunded", labelKey: "cps.status.refunded", icon: Undo2 },
];

function statusToStep(status?: string | null): number {
  if (!status) return -1;
  if (status === "pending" || status === "refund_requested") return 0;
  if (status === "approved") return 1;
  if (status === "refunded") return 2;
  if (status === "rejected") return 0;
  return -1;
}

export const PAYMENT_SAFETY_POLL_MS = 60_000;
/** Host decisions that end the wait; any later change is the player's own action (which invalidates). */
const TERMINAL_PAYMENT_STATUSES = new Set(["approved", "rejected", "refunded"]);

export function paymentPollInterval(status: string | null | undefined): number | false {
  if (typeof document !== "undefined" && document.hidden) return false;
  if (status && TERMINAL_PAYMENT_STATUSES.has(status)) return false;
  return PAYMENT_SAFETY_POLL_MS;
}

export function CinematicPaymentStage({
  sessionId,
  feeLabel,
  splitHalvesPackageLabel = null,
  onDone,
  allowPendingRechoice = false,
  hostMode = false,
  paymentId,
  paymentQrUrl,
}: Props) {
  const [stage, setStage] = useState<Stage>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [drag, setDrag] = useState(false);
  const [uploadStep, setUploadStep] = useState<"hashing" | "uploading" | "analyzing" | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const venueFn = useServerFn(choosePayAtVenue);
  const submitFn = useServerFn(submitReceipt);
  const refundFn = useServerFn(requestRefund);
  const decideFn = useServerFn(decidePayment);
  const myPayFn = useServerFn(getMyPayment);
  const { t: tx } = useI18n();
  const qc = useQueryClient();
  const [refundOpen, setRefundOpen] = useState(false);
  const [hostRejectOpen, setHostRejectOpen] = useState(false);
  const [rechooseOpen, setRechooseOpen] = useState(false);

  // Shares the session route's ["my-payment", sessionId, uid] entry: the
  // route's user-filtered participant_payments channel invalidates exactly
  // this key, so realtime is the primary refresh and one request serves both
  // observers. Polling is only a slow safety net for a dropped socket.
  const uid = useUserId();
  const myPay = useQuery({
    queryKey: ["my-payment", sessionId, uid ?? undefined],
    queryFn: () => myPayFn({ data: { session_id: sessionId } }),
    enabled: !hostMode && !!uid,
    refetchInterval: (query) => paymentPollInterval((query.state.data as any)?.status),
    refetchIntervalInBackground: false,
  });
  const status: string | null = (myPay.data as any)?.status ?? null;
  const paymentRowId: string | undefined = paymentId ?? (myPay.data as any)?.id;
  const rejectionReason: string | null = (myPay.data as any)?.rejection_reason ?? null;
  const flags: any = (myPay.data as any)?.receipt_flags ?? null;
  const ocr: any = (myPay.data as any)?.receipt_ocr ?? null;
  const ocrStatus: string | null = (myPay.data as any)?.receipt_ocr_status ?? null;
  const step = statusToStep(status);
  // An old payment row survives a leave/rejoin to preserve proof and moderation
  // history. It must not silently suppress the newly offered payment choices.
  // Settled/refund payments remain locked; the server RPC is authoritative.
  const canChangePendingMethod = mayChangeUnsettledPayment(status);
  const showChoices = shouldOfferPaymentChoices(status, allowPendingRechoice || rechooseOpen);
  const showTimeline = !hostMode && !!status && !showChoices;
  const paymentMethod: string | null = (myPay.data as any)?.method ?? null;
  const hasSavedReceipt = Boolean((myPay.data as any)?.receipt_path || (myPay.data as any)?.receipt_url);
  const showHostPaymentQr = shouldShowHostPaymentQr({
    hostMode, status, method: paymentMethod, hasReceipt: hasSavedReceipt, showChoices,
  });
  const recordedUnsettledPayment = !hostMode &&
    ["pending", "reupload_requested", "refund_requested"].includes(status ?? "") &&
    (paymentMethod === "venue" || hasSavedReceipt) && !showChoices;
  // Only show the per-field re-upload checklist when a previous attempt
  // actually failed (rejected, host asked for re-upload, or OCR came back
  // low-confidence). Otherwise we keep the generic upload tips.
  const priorAttemptFailed =
    status === "rejected" || status === "reupload_requested" || flags?.low_confidence === true;
  const missingFields = priorAttemptFailed ? deriveMissingFields(flags, ocr) : [];

  // Privacy-safe analytics: report OCR outcome once per payment attempt
  // when the async server-side scan finishes (low_confidence, rejected,
  // unreadable). The synchronous "success" / "failed" upload events are
  // logged in handleUpload above.
  const reportedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!paymentRowId) return;
    if (reportedFor.current === paymentRowId) return;
    if (ocrStatus !== "done" && status !== "rejected") return;
    let outcome: "low_confidence" | "rejected" | "unreadable" | null = null;
    let error_code: string | null = null;
    if (status === "rejected") {
      outcome = "rejected";
      error_code = "host_rejected";
    } else if (flags?.low_confidence === true) {
      const missing: string[] = Array.isArray(flags?.missing_fields) ? flags.missing_fields : [];
      outcome = missing.length > 0 ? "unreadable" : "low_confidence";
      error_code = missing.length > 0 ? "missing_fields" : "low_confidence";
    }
    if (!outcome) return;
    reportedFor.current = paymentRowId;
    void reportScanAnalytics({
      session_id: sessionId,
      payment_id: paymentRowId,
      scan_kind: "receipt_ocr",
      outcome,
      error_code,
      confidence: typeof flags?.confidence === "number" ? flags.confidence : null,
      missing_fields: Array.isArray(flags?.missing_fields) ? flags.missing_fields : null,
    });
  }, [paymentRowId, ocrStatus, status, flags, sessionId]);

  function pickFile(f: File | null) {
    // PATCH-21 — clear the previous attempt before validating the new one. The
    // refusal used to be written into state that was only ever cleared further
    // down this handler, behind an early return, so a refused file poisoned the
    // panel and the next valid file could never be submitted.
    setUploadError(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setFile(null);
    if (!f) return;
    const reason = describeImageRejection(f);
    if (reason) {
      setUploadError(reason);
      toast.error(reason);
      return;
    }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function handleVenue() {
    setStage("submitting");
    try {
      await venueFn({ data: { session_id: sessionId } });
      setStage("done");
      toast.success(tx("sessions.pay.toastVenue"));
      qc.invalidateQueries({ queryKey: ["my-payment", sessionId] });
      setTimeout(() => onDone?.(), 1100);
    } catch (e: any) {
      toast.error(e.message ?? tx("cps.errSave"));
      setStage("venue");
    }
  }

  async function handleUpload() {
    if (!file) return;
    setUploadError(null);
    setStage("submitting");
    try {
      setUploadStep("hashing");
      const hash = await sha256OfFile(file);
      const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase();
      const uid = await currentUserId();
      if (!uid) throw new Error(tx("cps.errSignIn"));
      // Path must be `${sessionId}/${userId}/...` to satisfy RLS:
      // "manual payments insert own" requires foldername[2] = auth.uid(),
      // and "manual payments read host" reads foldername[1] = sessionId.
      const path = `${sessionId}/${uid}/${crypto.randomUUID()}.${ext}`;
      setUploadStep("uploading");
      const up = await supabase.storage
        .from("manual-payments")
        .upload(path, file, { contentType: imageContentType(file), upsert: false });
      if (up.error) {
        const m = up.error.message ?? "";
        throw new Error(
          /payload too large|exceeded/i.test(m)
            ? tx("cps.errTooLarge")
            : /network|fetch/i.test(m)
              ? tx("cps.errNetwork")
              : `Upload failed: ${m}`,
        );
      }
      const { data: signed } = await supabase.storage
        .from("manual-payments")
        .createSignedUrl(path, 60 * 60 * 24 * 365);
      if (!signed?.signedUrl) throw new Error(tx("cps.errSignedUrl"));
      setUploadStep("analyzing");
      await submitFn({
        data: {
          session_id: sessionId,
          receipt_url: signed.signedUrl,
          receipt_path: path,
          receipt_hash: hash,
          notes: notes.trim() || undefined,
        },
      });
      setUploadStep(null);
      setStage("done");
      toast.success(tx("sessions.pay.toastReceipt"));
      qc.invalidateQueries({ queryKey: ["my-payment", sessionId] });
      // Privacy-safe analytics: outcome + image source + device class only.
      void reportScanAnalytics({
        session_id: sessionId,
        payment_id: paymentRowId ?? null,
        scan_kind: "receipt_ocr",
        outcome: "success",
        image_source: inferImageSource({ file }),
      });
      setTimeout(() => onDone?.(), 1200);
    } catch (e: any) {
      const msg = e?.message ?? tx("cps.errUpload");
      setUploadError(msg);
      toast.error(msg);
      setUploadStep(null);
      setStage("upload");
      void reportScanAnalytics({
        session_id: sessionId,
        scan_kind: "receipt_ocr",
        outcome: "failed",
        error_code: /too large/i.test(msg)
          ? "file_too_large"
          : /network/i.test(msg)
            ? "network"
            : /sign in/i.test(msg)
              ? "unauthenticated"
              : "upload_failed",
        image_source: inferImageSource({ file }),
      });
    }
  }

  return (
    <div className="space-y-4">
      {showTimeline && (
        <StatusTimeline
          status={status}
          step={step}
          rejectionReason={rejectionReason}
          flags={flags}
          ocrStatus={ocrStatus}
          onRequestRefund={() => setRefundOpen(true)}
          onReupload={() => setStage("upload")}
        />
      )}
      {!hostMode && canChangePendingMethod && !showChoices && (
        <button type="button" onClick={() => { setStage("idle"); setRechooseOpen(true); }}
          className="flex min-h-11 w-full items-center justify-center rounded-xl border border-emerald-core/40 bg-emerald-core/10 px-4 text-xs font-semibold text-emerald-glow">
          {tx("sessions.pay.changeMethod")}
        </button>
      )}
      {!hostMode && canChangePendingMethod && showChoices && (
        <p role="status" data-testid="previous-payment-rechoice" className="rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-[11px] leading-relaxed text-pearl">
          {tx("sessions.pay.earlierRecorded")}
        </p>
      )}
      {/* The pay-me code, for as long as the player still owes money. Sitting
          above the stage switch means it is on screen at "idle" too, not only
          after the player opens the upload flow. */}
      {recordedUnsettledPayment && (
        <p role="status" data-testid="recorded-payment-no-duplicate"
          className="rounded-2xl border border-gold/35 bg-gold/5 px-4 py-3 text-xs leading-relaxed text-pearl">
          <strong>{paymentMethod === "venue" ? tx("sessions.pay.venueSelected") : tx("sessions.pay.proofSubmitted")}.</strong>
          {" "}{tx("sessions.pay.recordedBody")}
        </p>
      )}
      {showHostPaymentQr && (
        <HostQrPanel url={paymentQrUrl ?? null} feeLabel={feeLabel} splitHalvesPackageLabel={splitHalvesPackageLabel} />
      )}
      {paymentRowId && <PaymentAttemptAudit paymentId={paymentRowId} />}
      {hostMode && paymentRowId && (
        <button
          onClick={() => setHostRejectOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-full border border-destructive/40 bg-destructive/10 py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-destructive"
        >
          <XCircle className="h-3.5 w-3.5" /> Reject payment
        </button>
      )}
      <AnimatePresence mode="wait">
        {stage === "idle" && showChoices && !hostMode && (
          <motion.div
            key="idle"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="grid gap-3 sm:grid-cols-2"
          >
            <PaymentOption
              tone="gold"
              icon={<Upload className="h-5 w-5" />}
              title={tx("sessions.pay.uploadReceipt")}
              caption={tx("cps.choiceUploadCaption", { fee: feeLabel })}
              onClick={() => setStage("upload")}
            />
            <PaymentOption
              tone="emerald"
              icon={<MapPin className="h-5 w-5" />}
              title={tx("sessions.pay.payAtVenue")}
              caption={tx("cps.choiceVenueCaption", { fee: feeLabel })}
              onClick={() => setStage("venue")}
            />
          </motion.div>
        )}

        {stage === "upload" && (
          <motion.div
            key="upload"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="rounded-3xl border border-[var(--border-active-gold)] bg-gradient-onyx p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
                {tx("sessions.pay.uploadReceipt")}
              </p>
              <button
                onClick={() => {
                  setStage("idle");
                  setFile(null);
                  setPreview(null);
                }}
                className="grid h-7 w-7 place-items-center rounded-full bg-card text-mist"
                aria-label={tx("sessions.pay.cancel")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {priorAttemptFailed ? (
              <ReuploadChecklist
                missingFields={missingFields}
                confidence={flags?.confidence ?? null}
                reason={status === "reupload_requested" ? rejectionReason : null}
              />
            ) : (
              <UploadGuidanceCard variant="receipt" />
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                pickFile(e.dataTransfer.files?.[0] ?? null);
              }}
              onClick={() => inputRef.current?.click()}
              className={`relative cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed transition-colors ${
                drag ? "border-emerald-glow bg-emerald-core/10" : "border-border bg-black/30"
              } px-5 py-8 text-center`}
            >
              {preview ? (
                <PrivateReceiptImage
                  src={preview}
                  alt={tx("cps.receiptPreviewAlt")}
                  className="mx-auto max-h-56 w-fit rounded-xl"
                  imgClassName="max-h-56 rounded-xl object-contain"
                />
              ) : (
                <div className="mx-auto flex max-w-xs flex-col items-center gap-2">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-core/15 text-emerald-glow">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                  <p className="font-display text-sm font-bold text-pearl">Drop receipt here</p>
                  <p className="text-[11px] text-mist">
                    Screenshot · {ALLOWED_IMAGE_LABEL} · up to 8 MB · keep amount and reference
                    visible
                  </p>
                </div>
              )}
              <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/heic,image/heif"
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              />
            </div>

            {uploadError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] text-destructive"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            {uploadStep && (
              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                  <span>
                    {uploadStep === "hashing"
                      ? tx("sessions.pay.hashing")
                      : uploadStep === "uploading"
                        ? tx("sessions.pay.uploadingSecurely")
                        : tx("sessions.pay.aiScan")}
                  </span>
                  <Loader2 className="h-3 w-3 animate-spin text-gold" />
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full bg-gradient-emerald transition-all duration-500"
                    style={{
                      width:
                        uploadStep === "hashing"
                          ? "20%"
                          : uploadStep === "uploading"
                            ? "60%"
                            : "92%",
                    }}
                  />
                </div>
              </div>
            )}

            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tx("cps.notePh")}
              maxLength={300}
              rows={2}
              className="mt-3 w-full resize-none rounded-2xl border border-border bg-black/30 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
            />

            <button
              disabled={!file || !!uploadStep}
              onClick={handleUpload}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald py-3 text-[12px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft disabled:opacity-50"
            >
              {uploadStep ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> {tx("sessions.pay.sending")}
                </>
              ) : (
                tx("sessions.pay.sendToHost")
              )}
            </button>
          </motion.div>
        )}

        {stage === "venue" && (
          <motion.div
            key="venue"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="rounded-3xl border border-emerald-core/40 bg-gradient-onyx p-5"
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
              {tx("sessions.pay.payAtVenue")}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-pearl">{tx("sessions.pay.settleOnArrival")}</h3>
            <p className="mt-1 text-[12px] leading-relaxed text-mist">
              {tx("sessions.pay.venueNote")}
              {(myPay.data as any)?.method === "upload" && canChangePendingMethod
                ? tx("sessions.pay.venueNoteUpload")
                : ""}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => setStage("idle")}
                className="flex-1 rounded-full border border-border bg-card py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
              >
                {tx("sessions.pay.back")}
              </button>
              <button
                onClick={handleVenue}
                className="flex-1 rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft"
              >
                {tx("sessions.pay.confirm")}
              </button>
            </div>
          </motion.div>
        )}

        {stage === "submitting" && (
          <motion.div
            key="submit"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="grid place-items-center rounded-3xl border border-border bg-gradient-onyx py-12"
          >
            <Loader2 className="h-8 w-8 animate-spin text-emerald-glow" />
            <p className="mt-3 text-[11px] uppercase tracking-[0.28em] text-mist">
              {tx("sessions.pay.sendingToHost")}
            </p>
          </motion.div>
        )}

        {stage === "done" && (
          <motion.div
            key="done"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="aura-emerald rounded-3xl"
          >
            <div className="grid place-items-center rounded-3xl border border-emerald-core/40 bg-gradient-onyx py-10">
              <CheckCircle2 className="h-10 w-10 text-emerald-glow" />
              <p className="mt-3 font-display text-lg font-bold text-pearl">{tx("cps.lockedIn")}</p>
              <p className="mt-1 text-[12px] text-mist">{tx("cps.hostNotified")}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {refundOpen && paymentRowId && (
          <RefundSheet
            paymentId={paymentRowId}
            onClose={() => setRefundOpen(false)}
            onSubmitted={() => {
              setRefundOpen(false);
              qc.invalidateQueries({ queryKey: ["my-payment", sessionId] });
            }}
            refundFn={refundFn}
          />
        )}
        {hostRejectOpen && paymentRowId && (
          <RejectSheet
            paymentId={paymentRowId}
            onClose={() => setHostRejectOpen(false)}
            onSubmitted={() => {
              setHostRejectOpen(false);
              qc.invalidateQueries({ queryKey: ["session-payments", sessionId] });
              qc.invalidateQueries({ queryKey: ["my-payment", sessionId] });
            }}
            decideFn={decideFn}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * The host's DuitNow QR - or an honest line when there is not one.
 *
 * The old render was a bare `paymentQrUrl &&` guard: on a paid session whose host
 * skipped the upload it drew nothing at all, so the player saw a fee, a
 * receipt uploader, and no hint that the payment details were simply missing.
 * Silence reads as "I must be looking in the wrong place". Say it instead, and
 * point at the two things that actually work: ask the host, or pay at venue.
 */
function HostQrPanel({ url, feeLabel, splitHalvesPackageLabel }: { url: string | null; feeLabel: string; splitHalvesPackageLabel?: string | null }) {
  const { t: tx } = useI18n();
  const [savingQr, setSavingQr] = useState(false);
  async function saveQr() {
    if (!url || savingQr) return;
    setSavingQr(true);
    try {
      const res = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!res.ok) throw new Error(tx("cps.qrUnavailable"));
      const blob = await res.blob();
      if (!blob.type.startsWith("image/")) throw new Error("Not a QR image");
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `ilwir-duitnow-qr.${blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png"}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      toast.success(tx("cps.qrSaved"));
    } catch {
      toast.error(tx("cps.errQrSave"));
    } finally {
      setSavingQr(false);
    }
  }
  if (!url) {
    return (
      <div className="rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          {tx("cps.noQrTitle")}
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          {tx("cps.noQrBody", { fee: feeLabel })}{" "}
          <strong className="text-foreground">{tx("sessions.pay.payAtVenue")}</strong>{" "}
          {tx("cps.noQrBodyEnd")}
        </p>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-gold/40 bg-white p-3 text-center">
      <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.28em] text-onyx/70">
        DuitNow QR · {feeLabel}
      </p>
      {splitHalvesPackageLabel && (
        <p className="mb-2 text-[10px] font-semibold tracking-wide text-onyx/75" data-testid="split-halves-qr-amount">
          {splitHalvesPackageLabel} · {feeLabel} · {tx("cps.payExact")}
        </p>
      )}
      <img
        src={url}
        alt={tx("cps.hostQrAlt")}
        className="mx-auto max-h-[min(50dvh,440px)] w-full max-w-[390px] rounded-xl object-contain"
      />
      <div className="mt-2 flex items-center justify-center gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-onyx/65">
          {tx("cps.scanBank")}
        </p>
        <button
          type="button"
          onClick={() => void saveQr()}
          disabled={savingQr}
          title={tx("cps.saveQr")}
          aria-label={tx("cps.saveQrAria")}
          className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full border border-onyx/15 text-onyx/80 transition hover:bg-onyx/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-50"
        >
          {savingQr ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        </button>
        <a href={url} target="_blank" rel="noopener noreferrer"
          className="text-[10px] font-semibold text-onyx/70 underline underline-offset-2">
          {tx("cps.openQr")}
        </a>
      </div>
    </div>
  );
}

function StatusTimeline({
  status,
  step,
  rejectionReason,
  flags,
  ocrStatus,
  onRequestRefund,
  onReupload,
}: {
  status: string;
  step: number;
  rejectionReason: string | null;
  flags: any;
  ocrStatus: string | null;
  onRequestRefund: () => void;
  onReupload: () => void;
}) {
  const { t: tx } = useI18n();
  const isRejected = status === "rejected";
  const isRefundReq = status === "refund_requested";
  const isReupload = status === "reupload_requested";
  const lowConfidence =
    (status === "pending" || isReupload) &&
    (flags?.low_confidence === true ||
      (ocrStatus === "done" &&
        flags &&
        flags.suspicious !== true &&
        flags.confidence != null &&
        flags.confidence < 0.5));
  return (
    <div className="rounded-3xl border border-border bg-gradient-onyx p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          {tx("cps.paymentStatus")}
        </p>
        <span
          className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] ${
            isRejected
              ? "border-destructive/50 text-destructive"
              : status === "approved"
                ? "border-emerald-core/50 text-emerald-glow"
                : status === "refunded"
                  ? "border-mist/40 text-mist"
                  : "border-gold/50 text-gold"
          }`}
        >
          {status.replace(/_/g, " ")}
        </span>
      </div>

      <div className="relative mt-4 flex items-center justify-between">
        <div className="absolute left-4 right-4 top-4 h-[2px] bg-border" />
        <div
          className={`absolute left-4 top-4 h-[2px] transition-all ${
            isRejected ? "bg-destructive/60" : "bg-gradient-emerald"
          }`}
          style={{ width: `${Math.max(0, step) * 50}%` }}
        />
        {TIMELINE.map((t, i) => {
          const Icon = t.icon;
          const reached = i <= step && !isRejected;
          return (
            <div key={t.key} className="relative z-10 flex flex-col items-center gap-1">
              <div
                className={`grid h-8 w-8 place-items-center rounded-full border-2 ${
                  reached
                    ? "border-emerald-glow bg-emerald-core/20 text-emerald-glow"
                    : "border-border bg-card text-mist"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
              <p className="text-[9px] uppercase tracking-[0.2em] text-mist">{tx(t.labelKey)}</p>
            </div>
          );
        })}
      </div>

      {isRejected && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="text-[12px] text-pearl">
            <p className="font-bold">Payment rejected</p>
            {rejectionReason && <p className="mt-1 text-mist">"{rejectionReason}"</p>}
            <p className="mt-1 text-[11px] text-mist">
              Refresh and resubmit a clearer receipt below.
            </p>
          </div>
        </div>
      )}

      {isReupload && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-gold/40 bg-gold/10 p-3">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
          <div className="flex-1 text-[12px] text-pearl">
            <p className="font-bold">Host requested a clearer screenshot</p>
            {rejectionReason && <p className="mt-1 text-mist">"{rejectionReason}"</p>}
            <button
              onClick={onReupload}
              className="mt-2 rounded-full bg-gold px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-onyx"
            >
              Upload again
            </button>
          </div>
        </div>
      )}

      {!isRejected && !isReupload && lowConfidence && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div className="flex-1 text-[12px] text-pearl">
            <p className="font-bold">We couldn't read your receipt clearly</p>
            <p className="mt-1 text-mist">
              The amount or recipient wasn't readable with confidence. The host has been asked to
              review — or you can re-upload a sharper screenshot now to speed things up.
            </p>
            <button
              onClick={onReupload}
              className="mt-2 rounded-full bg-amber-400 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-onyx"
            >
              Re-upload clearer screenshot
            </button>
          </div>
        </div>
      )}

      {isRefundReq && (
        <p className="mt-3 text-center text-[11px] text-mist">
          Refund requested — host will process shortly.
        </p>
      )}

      {status === "approved" && (
        <button
          onClick={onRequestRefund}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-border bg-card py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-mist hover:border-gold/40 hover:text-gold"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Request refund
        </button>
      )}
    </div>
  );
}

function RefundSheet({
  paymentId,
  refundFn,
  onClose,
  onSubmitted,
}: {
  paymentId: string;
  refundFn: any;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const { t: tx } = useI18n();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (reason.trim().length < 3) {
      toast.error(tx("cps.refundErrShort"));
      return;
    }
    setBusy(true);
    try {
      await refundFn({
        data: { payment_id: paymentId, reason: reason.trim() },
      });
      toast.success(tx("cps.refundSent"));
      onSubmitted();
    } catch (e: any) {
      toast.error(e.message ?? tx("cps.errRefund"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <SheetShell title={tx("cps.refundTitle")} accent="gold" onClose={onClose}>
      <p className="text-[12px] text-mist">
        {tx("cps.refundBody")}
      </p>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={tx("cps.refundPh")}
        rows={3}
        maxLength={500}
        className="mt-3 w-full resize-none rounded-2xl border border-border bg-black/30 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-gold focus:outline-none"
      />
      <button
        disabled={busy}
        onClick={go}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : tx("cps.refundSend")}
      </button>
    </SheetShell>
  );
}

function RejectSheet({
  paymentId,
  decideFn,
  onClose,
  onSubmitted,
}: {
  paymentId: string;
  decideFn: any;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const { t: tx } = useI18n();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      await decideFn({
        data: {
          payment_id: paymentId,
          decision: "rejected",
          reason: reason.trim() || undefined,
        },
      });
      toast.success(tx("cps.rejectSent"));
      onSubmitted();
    } catch (e: any) {
      toast.error(e.message ?? tx("cps.errReject"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <SheetShell title={tx("cps.rejectTitle")} accent="destructive" onClose={onClose}>
      <p className="text-[12px] text-mist">
        {tx("cps.rejectBody")}
      </p>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={tx("cps.rejectPh")}
        rows={3}
        maxLength={500}
        className="mt-3 w-full resize-none rounded-2xl border border-border bg-black/30 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-destructive focus:outline-none"
      />
      <button
        disabled={busy}
        onClick={go}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-destructive/40 bg-destructive/10 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-destructive disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : tx("cps.rejectConfirm")}
      </button>
    </SheetShell>
  );
}

function SheetShell({
  title,
  accent,
  onClose,
  children,
}: {
  title: string;
  accent: "gold" | "destructive";
  onClose: () => void;
  children: React.ReactNode;
}) {
  const accentCls =
    accent === "gold"
      ? "text-gold border-[var(--border-active-gold)]"
      : "text-destructive border-destructive/40";
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 40 }}
        animate={{ y: 0 }}
        exit={{ y: 40 }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-t-3xl border-t bg-card p-5 sm:rounded-3xl sm:border ${accentCls}`}
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em]">{title}</p>
          <button
            onClick={onClose}
            className="grid h-7 w-7 place-items-center rounded-full bg-background text-mist"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {children}
      </motion.div>
    </motion.div>
  );
}

function PaymentOption({
  tone,
  icon,
  title,
  caption,
  onClick,
}: {
  tone: "gold" | "emerald";
  icon: React.ReactNode;
  title: string;
  caption: string;
  onClick: () => void;
}) {
  const accent =
    tone === "gold"
      ? "border-[var(--border-active-gold)] text-gold"
      : "border-emerald-core/40 text-emerald-glow";
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className={`group relative overflow-hidden rounded-3xl border ${accent} bg-gradient-onyx p-5 text-left transition-shadow hover:shadow-emerald-soft`}
    >
      <div className="pointer-events-none absolute inset-0 shimmer-bar opacity-30 transition-opacity group-hover:opacity-60" />
      <div className="relative flex items-start gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-2xl bg-black/40">{icon}</div>
        <div className="flex-1">
          <p className="font-display text-sm font-bold text-pearl">{title}</p>
          <p className="mt-1 text-[11px] leading-snug text-mist">{caption}</p>
        </div>
      </div>
    </motion.button>
  );
}
