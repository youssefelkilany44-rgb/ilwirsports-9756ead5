import { useState } from "react";
import { motion } from "framer-motion";
import { Upload, MapPin, Loader2, X, CheckCircle2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { currentUserId } from "@/lib/current-user";
import {
  choosePayAtVenue,
  getMyPayment,
  submitReceipt,
} from "@/lib/payments-flow.functions";
import {
  isAllowedImage,
  sha256OfFile,
} from "@/lib/payment-image-utils";
import { PremiumButton } from "@/components/ui/ilwir";

/**
 * Cinematic two-card payment selector for paid sessions.
 * Shows current payment state if one exists.
 */
export function PaymentSelector({
  sessionId,
  feeCents,
  currency,
}: {
  sessionId: string;
  feeCents: number;
  currency: string;
}) {
  const qc = useQueryClient();
  const getPay = useServerFn(getMyPayment);
  const venueFn = useServerFn(choosePayAtVenue);
  const [busy, setBusy] = useState<"venue" | null>(null);
  const [showUpload, setShowUpload] = useState(false);

  const { data: pay } = useQuery({
    queryKey: ["my-payment", sessionId],
    queryFn: () => getPay({ data: { session_id: sessionId } }),
    refetchInterval: 12_000,
  });

  async function pickVenue() {
    setBusy("venue");
    try {
      await venueFn({ data: { session_id: sessionId } });
      toast.success("Pay at venue selected", {
        description: "Your QR unlocks once the host confirms at the venue.",
      });
      qc.invalidateQueries({ queryKey: ["my-payment", sessionId] });
      qc.invalidateQueries({ queryKey: ["attendance-pass", sessionId] });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  }

  if (pay) {
    return (
      <PaymentStatusCard
        method={pay.method}
        status={pay.status}
        amount={`${currency} ${(feeCents / 100).toFixed(2)}`}
      />
    );
  }

  return (
    <>
      <div className="space-y-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
          Choose how to pay · {currency} {(feeCents / 100).toFixed(2)}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <PayCard
            icon={Upload}
            tone="emerald"
            title="Upload Receipt"
            sub="DuitNow now · QR unlocks after host approval"
            onClick={() => setShowUpload(true)}
          />
          <PayCard
            icon={MapPin}
            tone="gold"
            title="Pay at Venue"
            sub="Secure your spot now · pay host on arrival"
            onClick={pickVenue}
            loading={busy === "venue"}
          />
        </div>
      </div>
      {showUpload && (
        <ReceiptUploadSheet
          sessionId={sessionId}
          onClose={() => setShowUpload(false)}
          onDone={() => {
            setShowUpload(false);
            qc.invalidateQueries({ queryKey: ["my-payment", sessionId] });
            qc.invalidateQueries({ queryKey: ["attendance-pass", sessionId] });
          }}
        />
      )}
    </>
  );
}

function PayCard({
  icon: Icon,
  tone,
  title,
  sub,
  onClick,
  loading,
}: {
  icon: any;
  tone: "emerald" | "gold";
  title: string;
  sub: string;
  onClick: () => void;
  loading?: boolean;
}) {
  const accent = tone === "emerald" ? "oklch(0.62 0.16 160)" : "oklch(0.78 0.13 80)";
  const accentText = tone === "emerald" ? "text-emerald-glow" : "text-gold";
  return (
    <motion.button
      onClick={onClick}
      disabled={loading}
      whileTap={{ scale: 0.97 }}
      whileHover={{ y: -3 }}
      className="group relative overflow-hidden rounded-2xl border border-border bg-gradient-onyx p-5 text-left shadow-elegant transition-colors hover:border-emerald-core/50 disabled:opacity-60"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{
          background: `radial-gradient(60% 60% at 30% 0%, ${accent}30, transparent 70%)`,
        }}
      />
      <div
        className={`relative grid h-11 w-11 place-items-center rounded-xl bg-card ${accentText}`}
        style={{ boxShadow: `0 0 24px ${accent}33 inset` }}
      >
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <Icon className="h-5 w-5" />
        )}
      </div>
      <h4 className="relative mt-4 font-display text-base font-bold text-pearl">
        {title}
      </h4>
      <p className="relative mt-1 text-[11px] leading-relaxed text-mist">{sub}</p>
    </motion.button>
  );
}

function PaymentStatusCard({
  method,
  status,
  amount,
}: {
  method: "upload" | "venue";
  status: "pending" | "approved" | "rejected";
  amount: string;
}) {
  const map = {
    "upload-pending": {
      tone: "gold" as const,
      title: "Awaiting host approval",
      sub: "Your receipt is in. We'll ping you the moment the host confirms.",
    },
    "upload-approved": {
      tone: "emerald" as const,
      title: "Receipt approved",
      sub: "QR Attendance Pass unlocked. See you at the venue.",
    },
    "upload-rejected": {
      tone: "gold" as const,
      title: "Receipt rejected",
      sub: "The host couldn't verify the upload. Please re-upload below.",
    },
    "venue-pending": {
      tone: "gold" as const,
      title: "Pay at venue selected",
      sub: "QR unlocks after the host confirms your payment on arrival.",
    },
    "venue-approved": {
      tone: "emerald" as const,
      title: "Payment confirmed",
      sub: "QR Attendance Pass unlocked. Bismillah.",
    },
    "venue-rejected": {
      tone: "gold" as const,
      title: "Payment not received",
      sub: "Reach out to the host through session chat to resolve.",
    },
  };
  const key = `${method}-${status}` as keyof typeof map;
  const c = map[key];
  const accent = c.tone === "emerald" ? "text-emerald-glow" : "text-gold";

  return (
    <div className="rounded-2xl border border-border bg-gradient-onyx p-4 shadow-elegant">
      <div className="flex items-start gap-3">
        <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-card ${accent}`}>
          {status === "approved" ? (
            <CheckCircle2 className="h-5 w-5" />
          ) : (
            <Loader2 className="h-5 w-5 animate-spin" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className={`text-[10px] font-bold uppercase tracking-[0.28em] ${accent}`}>
            {amount} · {method === "upload" ? "Receipt upload" : "Pay at venue"}
          </p>
          <h4 className="mt-1 font-display text-base font-bold text-pearl">
            {c.title}
          </h4>
          <p className="mt-1 text-[11px] leading-relaxed text-mist">{c.sub}</p>
        </div>
      </div>
    </div>
  );
}

function ReceiptUploadSheet({
  sessionId,
  onClose,
  onDone,
}: {
  sessionId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const submit = useServerFn(submitReceipt);
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  async function upload() {
    if (!file) return;
    if (!isAllowedImage(file)) {
      toast.error("Please upload a screenshot (PNG, JPG, or HEIC)");
      return;
    }
    setBusy(true);
    try {
      const uid = await currentUserId();
      if (!uid) throw new Error("Not signed in");
      const hash = await sha256OfFile(file);
      const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase();
      const path = `${sessionId}/${uid}/${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from("manual-payments")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const { data: pub } = supabase.storage
        .from("manual-payments")
        .getPublicUrl(path);
      await submit({
        data: {
          session_id: sessionId,
          receipt_url: pub.publicUrl,
          receipt_path: path,
          receipt_hash: hash,
          notes: notes || undefined,
        },
      });
      toast.success("Receipt uploaded", {
        description: "Awaiting host approval.",
      });
      onDone();
    } catch (e: any) {
      toast.error(e.message ?? "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center">
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="relative w-full max-w-md rounded-t-3xl border-t border-border bg-card p-6 sm:rounded-3xl sm:border"
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-background text-mist"
        >
          <X className="h-4 w-4" />
        </button>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          DuitNow Receipt
        </p>
        <h3 className="mt-1 font-display text-xl font-bold text-pearl">
          Upload your transfer
        </h3>
        <p className="mt-1 text-[12px] text-mist">
          Drop a clear photo of your DuitNow confirmation. Host will verify and
          unlock your QR within an hour.
        </p>

        <label className="mt-5 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-emerald-core/40 bg-background p-8 text-center transition-colors hover:border-emerald-core">
          <Upload className="h-7 w-7 text-emerald-glow" />
          <span className="text-sm font-semibold text-pearl">
            {file ? file.name : "Tap to choose receipt"}
          </span>
          <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
            Screenshot · PNG · JPG · HEIC · max 10MB
          </span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/heic,image/heif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              if (f && !isAllowedImage(f)) {
                toast.error("Screenshots only — PNG, JPG, or HEIC");
                return;
              }
              setFile(f);
            }}
          />
        </label>

        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional note for the host (reference, time)…"
          rows={2}
          className="mt-3 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
        />

        <PremiumButton
          variant="primary"
          size="lg"
          loading={busy}
          disabled={!file || busy}
          onClick={upload}
          className="mt-4 w-full uppercase tracking-[0.22em]"
        >
          Submit Receipt
        </PremiumButton>
      </motion.div>
    </div>
  );
}
