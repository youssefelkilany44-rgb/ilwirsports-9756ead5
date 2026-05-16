import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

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
  onClick,
}: {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  bands?: boolean;
  /** Thumbnail mode renders no reveal button; whole tile triggers onClick. */
  thumbnail?: boolean;
  onClick?: () => void;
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
    <div
      className={`relative overflow-hidden ${className ?? ""}`}
      onClick={thumbnail ? onClick : undefined}
    >
      <img
        src={src}
        alt={alt}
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
