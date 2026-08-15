import { useEffect, useRef, type RefObject } from "react";
import type { StorefrontVariant } from "./types";
import { useI18n } from "@/lib/i18n";
import { useMotionPreference } from "@/hooks/use-motion-preference";

export type QuickAddSheetProps = {
  open: boolean;
  variants: StorefrontVariant[];
  preorder?: boolean;
  triggerRef: RefObject<HTMLElement | null>;
  onSelect: (variant: StorefrontVariant) => void | Promise<void>;
  onClose: () => void;
};

export function QuickAddSheet({
  open,
  variants,
  preorder = false,
  triggerRef,
  onSelect,
  onClose,
}: QuickAddSheetProps) {
  const { t } = useI18n();
  const { reduced } = useMotionPreference();
  const firstOptionRef = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) {
      if (wasOpen.current) triggerRef.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    const frame = window.requestAnimationFrame(() => firstOptionRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, triggerRef]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-onyx/70 p-3" role="presentation">
      <div
        className={`w-full rounded-3xl border border-border bg-card p-5 shadow-elegant ${
          reduced ? "" : "motion-safe:animate-in motion-safe:slide-in-from-bottom-3"
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-add-title"
        data-testid="quick-add-sheet"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="quick-add-title" className="font-display text-lg font-bold text-pearl">
            {t("store.quickAdd.title")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-border px-3 py-1.5 text-xs text-mist hover:text-pearl"
            aria-label={t("store.quickAdd.close")}
          >
            {t("store.quickAdd.close")}
          </button>
        </div>
        <div className="mt-4 grid gap-2" role="listbox" aria-label={t("store.quickAdd.choose")}>
          {variants.map((variant, index) => {
            const pkg = variant.product_packages?.title;
            const label =
              [pkg, variant.size].filter(Boolean).join(" · ") ||
              variant.sku ||
              t("store.quickAdd.one");
            const disabled = !preorder && (variant.stock ?? 0) <= 0;
            return (
              <button
                key={variant.id}
                ref={index === 0 ? firstOptionRef : undefined}
                type="button"
                role="option"
                aria-selected="false"
                aria-label={t("store.quickAdd.option", { option: label })}
                disabled={disabled}
                onClick={() => void Promise.resolve(onSelect(variant)).catch(() => undefined)}
                className="flex min-h-11 items-center justify-between rounded-2xl border border-border px-4 py-3 text-start text-sm text-pearl transition hover:border-gold/50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>{label}</span>
                {disabled && <span className="text-xs text-mist">{t("store.quickAdd.soldOut")}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
