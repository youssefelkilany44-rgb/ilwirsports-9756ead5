import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Image as ImageIcon, Video, X } from "lucide-react";
import { tap, transitions } from "@/lib/motion";
import { useI18n } from "@/lib/i18n";

export function AttachmentMenu({
  onPickImage,
  onPickVideo,
  disabled,
}: {
  onPickImage: (file: File) => void;
  onPickVideo?: (file: File) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={wrapRef} className="relative">
      <motion.button
        type="button"
        disabled={disabled}
        whileTap={tap}
        transition={transitions.spring}
        onClick={() => setOpen((o) => !o)}
        className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-mist transition-colors hover:text-pearl hover:border-[var(--hairline-strong)] disabled:opacity-50"
        aria-label={t("chats.attachment.attach")}
        aria-expanded={open}
      >
        <motion.span
          key={open ? "x" : "plus"}
          initial={{ rotate: -45, opacity: 0 }}
          animate={{ rotate: 0, opacity: 1 }}
          transition={transitions.spring}
        >
          {open ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={transitions.springSoft}
            className="absolute bottom-14 left-0 z-40 w-44 overflow-hidden rounded-2xl border border-[var(--hairline-strong)] bg-card shadow-depth-3 backdrop-blur-xl"
          >
            <motion.button
              type="button"
              whileTap={tap}
              transition={transitions.spring}
              onClick={() => {
                setOpen(false);
                fileRef.current?.click();
              }}
              className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-pearl hover:bg-emerald-core/10"
            >
              <ImageIcon className="h-4 w-4 text-emerald-glow" /> {t("chats.attachment.photo")}
            </motion.button>
            {onPickVideo && (
              <motion.button
                type="button"
                data-testid="chat-attach-video-btn"
                whileTap={tap}
                transition={transitions.spring}
                onClick={() => {
                  setOpen(false);
                  videoRef.current?.click();
                }}
                className="flex w-full items-center gap-2 border-t border-border/50 px-4 py-3 text-left text-sm text-pearl hover:bg-emerald-core/10"
              >
                <Video className="h-4 w-4 text-gold" /> Video
              </motion.button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPickImage(f);
          e.target.value = "";
        }}
      />
      <input
        ref={videoRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && onPickVideo) onPickVideo(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}
