/**
 * CinematicPaymentStage — luxury two-card payment selector with
 * drag-and-drop receipt upload and pay-at-venue option. Consumes the
 * existing payments-flow server functions.
 */
import { useRef, useState } from "react";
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
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  choosePayAtVenue,
  decidePayment,
  getMyPayment,
  requestRefund,
  submitReceipt,
} from "@/lib/payments-flow.functions";

type Props = {
  sessionId: string;
  feeLabel: string;
  onDone?: () => void;
  /** When true, show host-only Reject sheet instead of participant Refund. */
  hostMode?: boolean;
  /** Required for hostMode: payment row id to act on. */
  paymentId?: string;
};

type Stage = "idle" | "upload" | "venue" | "submitting" | "done";

const TIMELINE: Array<{ key: string; label: string; icon: any }> = [
  { key: "submitted", label: "Submitted", icon: Receipt },
  { key: "approved", label: "Approved", icon: ShieldCheck },
  { key: "refunded", label: "Refunded", icon: Undo2 },
];

function statusToStep(status?: string | null): number {
  if (!status) return -1;
  if (status === "pending" || status === "refund_requested") return 0;
  if (status === "approved") return 1;
  if (status === "refunded") return 2;
  if (status === "rejected") return 0;
  return -1;
}

export function CinematicPaymentStage({
  sessionId,
  feeLabel,
  onDone,
  hostMode = false,
  paymentId,
}: Props) {
  const [stage, setStage] = useState<Stage>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const venueFn = useServerFn(choosePayAtVenue);
  const submitFn = useServerFn(submitReceipt);
  const refundFn = useServerFn(requestRefund);
  const decideFn = useServerFn(decidePayment);
  const myPayFn = useServerFn(getMyPayment);
  const qc = useQueryClient();
  const [refundOpen, setRefundOpen] = useState(false);
  const [hostRejectOpen, setHostRejectOpen] = useState(false);

  const myPay = useQuery({
    queryKey: ["my-payment", sessionId],
    queryFn: () => myPayFn({ data: { session_id: sessionId } }),
    enabled: !hostMode,
    refetchInterval: 12_000,
  });
  const status: string | null = (myPay.data as any)?.status ?? null;
  const paymentRowId: string | undefined =
    paymentId ?? (myPay.data as any)?.id;
  const rejectionReason: string | null =
    (myPay.data as any)?.rejection_reason ?? null;
  const step = statusToStep(status);
  const showTimeline = !hostMode && !!status;

  function pickFile(f: File | null) {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast.error("Please select an image");
      return;
    }
    if (f.size > 8 * 1024 * 1024) {
      toast.error("Receipt must be under 8 MB");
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
      toast.success("Marked as Pay at Venue — host notified");
      qc.invalidateQueries({ queryKey: ["my-payment", sessionId] });
      setTimeout(() => onDone?.(), 1100);
    } catch (e: any) {
      toast.error(e.message ?? "Could not save");
      setStage("venue");
    }
  }

  async function handleUpload() {
    if (!file) return;
    setStage("submitting");
    try {
      const ext = file.name.split(".").pop() ?? "jpg";
      const path = `${sessionId}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage
        .from("manual-payments")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) throw up.error;
      const { data: signed } = await supabase.storage
        .from("manual-payments")
        .createSignedUrl(path, 60 * 60 * 24 * 365);
      if (!signed?.signedUrl) throw new Error("Could not sign receipt");
      await submitFn({
        data: {
          session_id: sessionId,
          receipt_url: signed.signedUrl,
          receipt_path: path,
          notes: notes.trim() || undefined,
        },
      });
      setStage("done");
      toast.success("Receipt sent — awaiting host approval");
      qc.invalidateQueries({ queryKey: ["my-payment", sessionId] });
      setTimeout(() => onDone?.(), 1200);
    } catch (e: any) {
      toast.error(e.message ?? "Upload failed");
      setStage("upload");
    }
  }

  return (
    <div className="space-y-4">
      {showTimeline && (
        <StatusTimeline
          status={status}
          step={step}
          rejectionReason={rejectionReason}
          onRequestRefund={() => setRefundOpen(true)}
        />
      )}
      {hostMode && paymentRowId && (
        <button
          onClick={() => setHostRejectOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-full border border-destructive/40 bg-destructive/10 py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-destructive"
        >
          <XCircle className="h-3.5 w-3.5" /> Reject payment
        </button>
      )}
      <AnimatePresence mode="wait">
        {stage === "idle" && !status && !hostMode && (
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
              title="Upload receipt"
              caption={`Send a DuitNow / bank screenshot · ${feeLabel}`}
              onClick={() => setStage("upload")}
            />
            <PaymentOption
              tone="emerald"
              icon={<MapPin className="h-5 w-5" />}
              title="Pay at venue"
              caption={`Settle on arrival · ${feeLabel}`}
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
                Upload receipt
              </p>
              <button
                onClick={() => {
                  setStage("idle");
                  setFile(null);
                  setPreview(null);
                }}
                className="grid h-7 w-7 place-items-center rounded-full bg-card text-mist"
                aria-label="Cancel"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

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
                drag
                  ? "border-emerald-glow bg-emerald-core/10"
                  : "border-border bg-black/30"
              } px-5 py-8 text-center`}
            >
              {preview ? (
                <img
                  src={preview}
                  alt="Receipt preview"
                  className="mx-auto max-h-56 rounded-xl object-contain"
                />
              ) : (
                <div className="mx-auto flex max-w-xs flex-col items-center gap-2">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-core/15 text-emerald-glow">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                  <p className="font-display text-sm font-bold text-pearl">
                    Drop receipt here
                  </p>
                  <p className="text-[11px] text-mist">
                    PNG / JPG · up to 8 MB · clear amount visible
                  </p>
                </div>
              )}
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              />
            </div>

            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note for the host…"
              maxLength={300}
              rows={2}
              className="mt-3 w-full resize-none rounded-2xl border border-border bg-black/30 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
            />

            <button
              disabled={!file}
              onClick={handleUpload}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald py-3 text-[12px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft disabled:opacity-50"
            >
              Send to host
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
              Pay at venue
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-pearl">
              Settle on arrival
            </h3>
            <p className="mt-1 text-[12px] text-mist">
              The host will be notified. Show this confirmation when you check
              in.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => setStage("idle")}
                className="flex-1 rounded-full border border-border bg-card py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
              >
                Back
              </button>
              <button
                onClick={handleVenue}
                className="flex-1 rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft"
              >
                Confirm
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
              Sending to host…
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
              <p className="mt-3 font-display text-lg font-bold text-pearl">
                Locked in
              </p>
              <p className="mt-1 text-[12px] text-mist">
                Host has been notified.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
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
        <div className="grid h-11 w-11 place-items-center rounded-2xl bg-black/40">
          {icon}
        </div>
        <div className="flex-1">
          <p className="font-display text-sm font-bold text-pearl">{title}</p>
          <p className="mt-1 text-[11px] leading-snug text-mist">{caption}</p>
        </div>
      </div>
    </motion.button>
  );
}
