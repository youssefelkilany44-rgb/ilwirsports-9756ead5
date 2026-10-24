import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ZoomIn, ZoomOut, Download, ShieldAlert, Clock } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type AiBadge = "VERIFIED" | "NEEDS REVIEW" | "POSSIBLE DUPLICATE" | "LOW QUALITY" | "SUSPICIOUS";

export function getAiBadge(row: any, isDuplicateHash = false): AiBadge {
  const f = row?.receipt_flags ?? {};
  if (f.duplicate || isDuplicateHash) return "POSSIBLE DUPLICATE";
  if (f.tamper || f.ai_generated) return "SUSPICIOUS";
  if (f.suspicious || row?.manual_review_status === "needs_review") return "NEEDS REVIEW";
  if (f.low_quality) return "LOW QUALITY";
  if (row?.receipt_ocr_status === "done") return "VERIFIED";
  return "NEEDS REVIEW";
}

export function aiBadgeTone(b: AiBadge) {
  switch (b) {
    case "VERIFIED":
      return "border-emerald-core/50 text-emerald-glow bg-emerald-core/10";
    case "POSSIBLE DUPLICATE":
    case "SUSPICIOUS":
      return "border-rose-500/60 text-rose-300 bg-rose-500/10 animate-pulse";
    case "LOW QUALITY":
      return "border-amber-500/50 text-amber-300 bg-amber-500/10";
    default:
      return "border-gold/50 text-gold bg-gold/10";
  }
}

type Props = {
  open: boolean;
  onClose: () => void;
  receiptUrl: string | null;
  uploadedAt?: string | null;
  amount?: string;
  badge?: AiBadge;
  ocrSummary?: string | null;
};

export function ReceiptModal({
  open,
  onClose,
  receiptUrl,
  uploadedAt,
  amount,
  badge,
  ocrSummary,
}: Props) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && receiptUrl && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[200] flex flex-col bg-black/95 backdrop-blur-xl"
          onClick={onClose}
        >
          {/* Top bar */}
          <div
            className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-pearl">
              {badge && (
                <span
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] ${aiBadgeTone(badge)}`}
                >
                  <DiamondIcon className="mr-1 inline h-3 w-3" />
                  {badge}
                </span>
              )}
              {amount && <span className="text-sm font-semibold">{amount}</span>}
              {uploadedAt && (
                <span className="hidden items-center gap-1 text-[11px] text-mist sm:inline-flex">
                  <Clock className="h-3 w-3" />
                  {new Date(uploadedAt).toLocaleString()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/5 text-pearl hover:bg-white/10"
                aria-label="Zoom out"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="w-12 text-center text-xs text-mist">{Math.round(zoom * 100)}%</span>
              <button
                onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
                className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/5 text-pearl hover:bg-white/10"
                aria-label="Zoom in"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <a
                href={receiptUrl}
                download
                target="_blank"
                rel="noopener noreferrer"
                className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/5 text-pearl hover:bg-white/10"
                aria-label="Download receipt"
                onClick={(e) => e.stopPropagation()}
              >
                <Download className="h-4 w-4" />
              </a>
              <button
                onClick={onClose}
                className="grid h-9 w-9 place-items-center rounded-full bg-pearl text-onyx hover:bg-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Image */}
          <div
            className="flex-1 overflow-auto p-4"
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => {
              if (!e.ctrlKey && !e.metaKey) return;
              e.preventDefault();
              setZoom((z) => Math.max(0.5, Math.min(4, z - Math.sign(e.deltaY) * 0.15)));
            }}
          >
            <div className="mx-auto flex min-h-full items-center justify-center">
              <img
                src={receiptUrl}
                alt="Payment receipt"
                style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
                className="max-h-[80vh] max-w-full rounded-xl shadow-2xl transition-transform duration-150"
              />
            </div>
          </div>

          {/* AI scan footer */}
          {(ocrSummary || badge) && (
            <div
              className="border-t border-white/10 bg-black/60 px-4 py-3 text-[12px] text-mist"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto flex max-w-3xl items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                <p className="leading-relaxed">
                  {ocrSummary ??
                    "AI scan complete. Review badges above for any flags before approving."}
                </p>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
