import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ChevronLeft } from "lucide-react";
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

type PackageGroup = {
  key: string;
  title: string;
  sort: number | null;
  variants: StorefrontVariant[];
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
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const firstOptionRef = useRef<HTMLButtonElement | null>(null);
  const kitButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const wasOpen = useRef(false);

  const groups = useMemo<PackageGroup[]>(() => {
    const map = new Map<string, PackageGroup>();
    let hasSort = false;
    for (const v of variants) {
      const pkg = v.product_packages;
      const key = pkg?.code ?? pkg?.title ?? "_no_package";
      const title = pkg?.title ?? v.size ?? v.sku ?? "";
      const sort = pkg?.sort ?? null;
      if (sort != null) hasSort = true;
      const existing = map.get(key);
      if (existing) {
        existing.variants.push(v);
      } else {
        map.set(key, { key, title, sort, variants: [v] });
      }
    }
    const list = Array.from(map.values());
    if (hasSort) {
      list.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    }
    return list;
  }, [variants]);

  const isMultiGroup = groups.length > 1;
  const activeGroup =
    isMultiGroup && selectedKey ? groups.find((g) => g.key === selectedKey) ?? null : null;

  useEffect(() => {
    if (!open) {
      setSelectedKey(null);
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

  // Focus management when transitioning between Step 1 and Step 2
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => firstOptionRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open, selectedKey]);

  const handleSelectGroup = (key: string) => {
    setSelectedKey(key);
  };

  const handleBack = () => {
    const prevKey = selectedKey;
    setSelectedKey(null);
    window.requestAnimationFrame(() => {
      if (prevKey && kitButtonRefs.current[prevKey]) {
        kitButtonRefs.current[prevKey]?.focus();
      } else {
        firstOptionRef.current?.focus();
      }
    });
  };

  if (!open) return null;

  // Single step if only 1 package/group (or no packages)
  if (!isMultiGroup || !activeGroup) {
    const isStep1 = isMultiGroup;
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
            {isStep1
              ? groups.map((group, index) => {
                  const title = group.title || t("store.quickAdd.one");
                  const isPurchasable = group.variants.some((v) => preorder || (v.stock ?? 0) > 0);
                  const disabled = !isPurchasable;
                  return (
                    <button
                      key={group.key}
                      ref={(el) => {
                        kitButtonRefs.current[group.key] = el;
                        if (index === 0) firstOptionRef.current = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected="false"
                      aria-label={t("store.quickAdd.chooseKit", { option: title })}
                      disabled={disabled}
                      onClick={() => handleSelectGroup(group.key)}
                      className="flex min-h-11 items-center justify-between rounded-2xl border border-border px-4 py-3 text-start text-sm text-pearl transition hover:border-gold/50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span>{title}</span>
                      {disabled && (
                        <span className="text-xs text-mist">{t("store.quickAdd.soldOut")}</span>
                      )}
                    </button>
                  );
                })
              : variants.map((variant, index) => {
                  const label = variant.size || variant.sku || t("store.quickAdd.one");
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
                      {disabled && (
                        <span className="text-xs text-mist">{t("store.quickAdd.soldOut")}</span>
                      )}
                    </button>
                  );
                })}
          </div>
        </div>
      </div>
    );
  }

  // Step 2: Chosen kit sizes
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
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleBack}
              className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs text-mist hover:text-pearl"
              aria-label={t("store.quickAdd.back")}
            >
              <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              <span>{t("store.quickAdd.back")}</span>
            </button>
            <h2 id="quick-add-title" className="font-display text-lg font-bold text-pearl">
              {activeGroup.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-border px-3 py-1.5 text-xs text-mist hover:text-pearl"
            aria-label={t("store.quickAdd.close")}
          >
            {t("store.quickAdd.close")}
          </button>
        </div>
        <div className="mt-4 grid gap-2" role="listbox" aria-label={t("store.quickAdd.chooseSize")}>
          {activeGroup.variants.map((variant, index) => {
            const label = variant.size || variant.sku || t("store.quickAdd.one");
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
                {disabled && (
                  <span className="text-xs text-mist">{t("store.quickAdd.soldOut")}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
