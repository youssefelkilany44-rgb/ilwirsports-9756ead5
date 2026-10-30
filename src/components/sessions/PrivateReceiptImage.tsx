import { useEffect, useRef, useState } from "react";
import { Expand, Eye, EyeOff } from "lucide-react";

/**
 * Wraps an <img> with a privacy blur that hides sensitive account numbers,
 * IC numbers, and phone numbers that often appear on bank screenshots.
 *
 * - Defaults to blurred (`revealed = false`).
 * - Tap the eye button to reveal. After AUTO_HIDE_MS we re-blur automatically
 *   so a screenshot left open on screen doesn't leak.
 * - When `bands` is true, also overlays gradient masks across the rows most
 *   likely to contain account/phone digits (top-third and bottom-third),
 *   matching the typical layout of Maybank / CIMB / DuitNow confirmations.
 */
const AUTO_HIDE_MS = 6000;

export function PrivateReceiptImage({
  src,
  alt,
  className,
  imgClassName,
  bands = true,
  thumbnail = false,
}: {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  bands?: boolean;
  /**
   * Thumbnail mode: no reveal button, the whole tile is one "view receipt"
   * button. It still blurs (privacy), but it must *look* tappable — a blurred
   * square with no affordance reads as a broken image, which is exactly how the
   * host saw it in the payments console.
   */
  thumbnail?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!revealed) return;
    timerRef.current = window.setTimeout(() => setRevealed(false), AUTO_HIDE_MS);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [revealed]);

  return (
    <div className={`relative overflow-hidden ${className ?? ""}`}>
      {/*
        The wrapper always forwards the caller's `alt`. In thumbnail mode the
        parent passes `alt=""` and this img is `aria-hidden`: the surrounding
        tile is the button and already carries "View payment receipt full
        screen", so naming the image too would double-announce the action.
      */}
      <img
        src={src}
        alt={alt}
        aria-hidden={thumbnail || undefined}
        className={`${imgClassName ?? ""} transition-[filter] duration-300`}
        style={{ filter: revealed ? "none" : "blur(14px)" }}
      />

      {bands && !revealed && (
        <>
          {/* Top band — bank header / from-account row */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-[12%] h-[14%] backdrop-blur-2xl"
            style={{ background: "rgba(10,10,10,0.35)" }}
          />
          {/* Bottom band — recipient account / reference rows */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-[18%] h-[18%] backdrop-blur-2xl"
            style={{ background: "rgba(10,10,10,0.35)" }}
          />
        </>
      )}

      {!thumbnail && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setRevealed((r) => !r);
          }}
          className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full border border-white/20 bg-black/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-pearl backdrop-blur hover:bg-black/80"
          aria-label={revealed ? "Hide sensitive details" : "Reveal sensitive details"}
        >
          {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          {revealed ? "Hide" : "Reveal"}
        </button>
      )}

      {thumbnail && (
        // Visual affordance only — the parent tile is the interactive button, so
        // this must never be a nested <button>. Blur stays: privacy is not a bug.
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 grid place-items-center bg-gradient-to-t from-black/70 via-black/20 to-black/40"
        >
          <span className="grid h-8 w-8 place-items-center rounded-full border border-white/25 bg-black/60 text-pearl shadow-lg backdrop-blur-xl">
            <Expand className="h-4 w-4" />
          </span>
        </div>
      )}

      {!revealed && !thumbnail && (
        <div
          aria-hidden
          className="pointer-events-none absolute left-2 top-2 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
        >
          Privacy on
        </div>
      )}
    </div>
  );
}
