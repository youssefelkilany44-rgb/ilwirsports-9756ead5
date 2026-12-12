/**
 * PremiumSheet — bottom-sheet primitive used app-wide for emotional prompts
 * (Dua-before-leaving, Share, Confirm). Shared backdrop blur, spring entry,
 * gold underline header, accent halo. Centers on >=sm breakpoint.
 */
import * as React from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Eyebrow chip shown above the title (uppercase, tracked). */
  eyebrow?: React.ReactNode;
  /** Display title; rendered below the eyebrow with a gold underline accent. */
  title?: React.ReactNode;
  /** Tone of the surface accents. */
  tone?: "emerald" | "gold";
  /** When true, clicking the backdrop closes the sheet. Default true. */
  dismissOnBackdrop?: boolean;
  /** Hide the corner close button. */
  hideClose?: boolean;
  className?: string;
  /** Pinned below the scrolling body, so a commit control is always on screen. */
  footer?: React.ReactNode;
  children: React.ReactNode;
};

export function PremiumSheet({
  open,
  onClose,
  eyebrow,
  title,
  tone = "emerald",
  dismissOnBackdrop = true,
  hideClose,
  className,
  footer,
  children,
}: Props) {
  const accent =
    tone === "gold"
      ? "border-[var(--border-active-gold)] glow-gold-md"
      : "border-[var(--border-active-emerald)] glow-emerald-md";

  // Mark <body> while open so global CSS can stop background maps (Leaflet)
  // from stealing taps, scroll-zoom, or wheel events under the modal.
  React.useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const body = document.body;
    const prev = body.dataset.modalOpenCount;
    const next = (parseInt(prev ?? "0", 10) || 0) + 1;
    body.dataset.modalOpenCount = String(next);
    body.classList.add("modal-open");
    return () => {
      const cur = parseInt(body.dataset.modalOpenCount ?? "1", 10) || 1;
      const after = Math.max(0, cur - 1);
      if (after === 0) {
        delete body.dataset.modalOpenCount;
        body.classList.remove("modal-open");
      } else {
        body.dataset.modalOpenCount = String(after);
      }
    };
  }, [open]);

  // Escape-to-close for keyboard accessibility (R160)
  React.useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const sheetNode = (
    <AnimatePresence>
      {open && (
        <motion.div
          aria-modal="true"
          role="dialog"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={transitions.fast}
          onClick={dismissOnBackdrop ? onClose : undefined}
          className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end justify-center bg-onyx/80 backdrop-blur-md sm:items-center"
        >
          <motion.div
            initial={{ y: 60, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 50, opacity: 0, scale: 0.98 }}
            transition={transitions.springSoft}
            onClick={(e) => e.stopPropagation()}
            style={{ maxHeight: "88dvh" }}
            className={cn(
              "relative flex w-full max-w-md flex-col overflow-hidden rounded-t-[var(--radius-sheet)] border bg-gradient-onyx p-6 shadow-depth-4 sm:rounded-[var(--radius-sheet)]",
              accent,
              className,
            )}
          >
            {/* Tonal halos */}
            <div
              aria-hidden
              className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full blur-3xl"
              style={{
                background:
                  tone === "gold" ? "oklch(0.78 0.12 82 / 0.18)" : "oklch(0.68 0.16 158 / 0.22)",
              }}
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-20 -left-20 h-56 w-56 rounded-full blur-3xl"
              style={{
                background:
                  tone === "gold" ? "oklch(0.68 0.16 158 / 0.10)" : "oklch(0.78 0.12 82 / 0.10)",
              }}
            />

            {!hideClose && (
              <motion.button
                whileTap={tap}
                transition={transitions.spring}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="absolute end-3 top-3 z-20 grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-mist hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </motion.button>
            )}

            {(eyebrow || title) && (
              <header className="relative mb-4 shrink-0 pe-14">
                {eyebrow && (
                  <p
                    className={cn(
                      "flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.3em]",
                      tone === "gold" ? "text-gold" : "text-emerald-glow",
                    )}
                  >
                    {eyebrow}
                  </p>
                )}
                {title && (
                  <h2 className="mt-1.5 font-display text-xl font-bold text-pearl">{title}</h2>
                )}
                <span
                  aria-hidden
                  className={cn(
                    "mt-3 block h-px w-12 rounded-full",
                    tone === "gold" ? "bg-gradient-gold" : "bg-gradient-emerald",
                  )}
                />
              </header>
            )}

            <div
              className="relative -mx-6 min-h-0 flex-1 overflow-y-auto overscroll-contain px-6"
              style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}
            >
              {children}
            </div>

            {footer ? (
              <div
                className="relative -mx-6 shrink-0 px-6 pt-3"
                style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.25rem)" }}
              >
                {footer}
              </div>
            ) : null}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") return null;
  return createPortal(sheetNode, document.body);
}
