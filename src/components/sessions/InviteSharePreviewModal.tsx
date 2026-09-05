import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  Loader2,
  Share2,
  X,
  Download,
  Copy,
  Check,
  RefreshCw,
  AlertTriangle,
  ImageOff,
} from "lucide-react";
import {
  getCachedInviteImage,
  clearInviteImageCache,
  type InviteImageInput,
} from "@/lib/invite-image";

type Props = {
  open: boolean;
  onClose: () => void;
  onConfirm: (blob: Blob | null, caption: string) => void;
  input: InviteImageInput;
  caption: string;
  desktop?: boolean;
  onPosterGenerated?: (info: { bytes: number; durationMs: number; attempt: number }) => void;
  onPosterFailed?: (info: { message: string; attempt: number }) => void;
};

export function InviteSharePreviewModal({
  open,
  onClose,
  onConfirm,
  input,
  caption,
  desktop,
  onPosterGenerated,
  onPosterFailed,
}: Props) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipImage, setSkipImage] = useState(false);
  const [editedCaption, setEditedCaption] = useState(caption);
  const [attempt, setAttempt] = useState(0);
  const initialCaptionRef = useRef(caption);

  // Reset state whenever the modal opens for a new invite.
  useEffect(() => {
    if (!open) return;
    initialCaptionRef.current = caption;
    setEditedCaption(caption);
    setSkipImage(false);
    setError(null);
    setBlob(null);
    setPreviewUrl(null);
    setAttempt((a) => a + 1);
  }, [open, caption]);

  // Generate / load image whenever attempt counter or input changes.
  useEffect(() => {
    if (!open || skipImage) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const startedAt = performance.now();
    getCachedInviteImage(input)
      .then((res) => {
        if (cancelled) return;
        setBlob(res.blob);
        setPreviewUrl(res.objectUrl);
        onPosterGenerated?.({
          bytes: res.blob.size,
          durationMs: Math.round(performance.now() - startedAt),
          attempt,
        });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : "Couldn't generate the invite image";
        setError(msg);
        setBlob(null);
        setPreviewUrl(null);
        onPosterFailed?.({ message: msg, attempt });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, input, attempt, skipImage, onPosterGenerated, onPosterFailed]);

  function retry() {
    clearInviteImageCache();
    setSkipImage(false);
    setAttempt((a) => a + 1);
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(editedCaption);
      setCopied(true);
      toast.success("Caption copied");
      setTimeout(() => setCopied(false), 1400);
    } catch {
      toast.error("Couldn't copy caption");
    }
  }

  function downloadImage() {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ilwir-invite.jpg";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  const canShare = !loading && (skipImage || !!blob);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 backdrop-blur-md sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 40, opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", damping: 24, stiffness: 260 }}
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border border-emerald-core/30 bg-gradient-to-b from-card to-background p-4 shadow-[0_0_60px_-10px_rgba(16,185,129,0.45)] sm:rounded-3xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
                  Preview Invite
                </p>
                <p className="text-[11px] text-mist">Tweak the caption, then share on WhatsApp</p>
              </div>
              <button
                onClick={onClose}
                aria-label="Close"
                className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist hover:text-pearl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative mx-auto aspect-[4/5] max-h-[min(52vh,480px)] w-full max-w-[300px] overflow-hidden rounded-2xl border border-emerald-core/30 bg-black">
              {skipImage ? (
                <div className="absolute inset-0 grid place-items-center gap-2 p-3 text-center text-mist">
                  <ImageOff className="h-6 w-6 text-mist" />
                  <p className="text-[11px] uppercase tracking-[0.2em]">Sharing without image</p>
                  <button
                    onClick={retry}
                    className="mt-1 inline-flex items-center gap-1 rounded-full border border-emerald-core/50 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
                  >
                    <RefreshCw className="h-3 w-3" /> Try image again
                  </button>
                </div>
              ) : loading ? (
                <div className="absolute inset-0 grid place-items-center text-emerald-glow">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              ) : error ? (
                <div className="absolute inset-0 grid place-items-center gap-2 p-3 text-center">
                  <AlertTriangle className="h-6 w-6 text-rose-300" />
                  <p className="text-[11px] font-semibold text-rose-200">Image failed to load</p>
                  <p className="text-[10px] text-mist line-clamp-2">{error}</p>
                  <div className="mt-1 flex gap-1.5">
                    <button
                      onClick={retry}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-core/50 bg-emerald-core/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                    <button
                      onClick={() => setSkipImage(true)}
                      className="rounded-full border border-border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-mist hover:text-pearl"
                    >
                      Share text only
                    </button>
                  </div>
                </div>
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Invite preview"
                  className="h-full w-full object-contain"
                  onError={() => setError("Preview image dropped — tap retry")}
                />
              ) : null}
            </div>

            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="invite-caption-edit"
                  className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
                >
                  Caption
                </label>
                {editedCaption !== initialCaptionRef.current && (
                  <button
                    onClick={() => setEditedCaption(initialCaptionRef.current)}
                    className="text-[10px] uppercase tracking-[0.18em] text-mist hover:text-pearl"
                  >
                    Reset
                  </button>
                )}
              </div>
              <textarea
                id="invite-caption-edit"
                value={editedCaption}
                onChange={(e) => setEditedCaption(e.target.value)}
                rows={5}
                className="max-h-40 w-full resize-y break-words rounded-xl border border-border/70 bg-black/40 p-2.5 text-[11px] leading-snug text-pearl/90 outline-none focus:border-emerald-core/50"
              />
            </div>

            {desktop && (
              <p className="mt-2 text-center text-[10px] uppercase tracking-[0.22em] text-gold">
                Desktop: WhatsApp Web opens with caption — attach the downloaded image
              </p>
            )}

            <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-3 border-t border-border/80 bg-card/95 px-4 pt-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={copyCaption}
                  className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border border-border text-[11px] font-bold uppercase tracking-[0.18em] text-pearl hover:border-emerald-core/40 hover:text-emerald-glow"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Caption"}
                </button>
                <button
                  onClick={downloadImage}
                  disabled={!blob}
                  className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border border-gold/40 text-[11px] font-bold uppercase tracking-[0.18em] text-gold hover:bg-gold/10 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save
                </button>
              </div>

              <motion.button
                whileTap={{ scale: 0.96 }}
                disabled={!canShare}
                onClick={() => onConfirm(skipImage ? null : blob, editedCaption)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#25D366]/60 bg-gradient-to-r from-[#25D366]/25 to-emerald-core/20 text-[12px] font-black uppercase tracking-[0.22em] text-[#7CE7A3] shadow-[0_0_24px_-6px_rgba(37,211,102,0.7)] disabled:opacity-50"
              >
                <Share2 className="h-4 w-4" />
                {skipImage ? "Share text on WhatsApp" : "Share on WhatsApp"}
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
