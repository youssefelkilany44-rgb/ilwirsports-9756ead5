/**
 * Full-screen Qibla surface.
 *
 * The compass used to exist only inside the Deen tab, which made it feel buried
 * and small. This is the same component (one implementation, one bearing
 * calculation) on its own obsidian surface, reachable from Deen and from a
 * session — it works wherever the device has a location fix.
 */
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, MapPin } from "lucide-react";
import { QiblaCompass } from "@/components/deen/QiblaCompass";
import { useI18n } from "@/lib/i18n";

export function QiblaFullScreen({
  open,
  onClose,
  coords,
  onRequestLocation,
  locationLabel,
}: {
  open: boolean;
  onClose: () => void;
  coords: { lat: number; lng: number } | null;
  onRequestLocation: () => void;
  locationLabel?: string | null;
}) {
  const { t } = useI18n();
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  // Portal: callers render this inside animated sections whose transforms would
  // otherwise become the containing block for `fixed`.
  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("deen.qibla.title")}
      className="fixed inset-0 z-[120] overflow-y-auto overscroll-contain bg-obsidian"
      style={{
        backgroundImage:
          "radial-gradient(80% 55% at 50% 0%, oklch(0.30 0.05 160 / 0.55), transparent 70%)",
      }}
    >
      <div
        className="mx-auto flex min-h-full w-full max-w-lg flex-col px-5 pb-10"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 1rem)" }}
      >
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.34em] text-gold">
              {t("deen.qibla.title")}
            </p>
            <p className="mt-1 truncate text-[12px] text-mist">
              {locationLabel?.trim() || t("deen.qibla.subtitle")}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close Qibla compass"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/15 bg-white/5 text-pearl transition hover:border-gold/50 hover:text-gold active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        <div className="mt-8 flex flex-1 flex-col justify-center">
          <QiblaCompass coords={coords} onRequestLocation={onRequestLocation} />
        </div>

        <p className="mt-6 flex items-start gap-2 text-[11px] leading-relaxed text-mist">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
          <span>
            The bearing is computed from your location to the Kaaba. Live tracking needs a device
            compass and permission — without it, the dial stays North-up and shows the true bearing.
          </span>
        </p>
      </div>
    </div>,
    document.body,
  );
}
