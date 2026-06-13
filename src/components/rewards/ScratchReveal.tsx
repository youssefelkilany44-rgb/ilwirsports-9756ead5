import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { haptic, milestoneHaptic } from "@/lib/haptics";

const STORAGE_PREFIX = "ilwir.reward.revealed.";
const SCRATCH_THRESHOLD = 14; // pointer-move ticks needed to lift the foil

function storageKey(code: string) {
  return `${STORAGE_PREFIX}${code}`;
}

export function isRewardRevealed(code: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(storageKey(code)) === "1";
  } catch {
    return true;
  }
}

function markRevealed(code: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(code), "1");
  } catch {
    /* quota / private mode — non-fatal */
  }
}

/**
 * Gold-foil "scratch card" overlay for a freshly-unlocked reward code.
 *
 * Reveal state lives entirely in localStorage keyed by reward_code — no
 * schema change, no server write. Once a user reveals a code, the overlay
 * never returns for that code, even across reloads / other devices that
 * share the same browser profile.
 *
 * Motion-prefs aware:
 *  - Full motion: drag/swipe to scratch off (pointer-move counter), tiny
 *    shimmer underneath, haptic tick per swipe + milestone burst on reveal.
 *  - Reduced motion: a single "Tap to reveal" button replaces the swipe.
 *
 * The component is a transparent wrapper — it renders `children` underneath
 * a foil layer that fades away on reveal. Layout is identical pre/post.
 */
export function ScratchReveal({
  code,
  label,
  children,
  className,
}: {
  code: string;
  label?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { reduced } = useMotionPreference();
  const [revealed, setRevealed] = useState<boolean>(() => isRewardRevealed(code));
  const tickRef = useRef(0);

  // If a different code is hot-swapped into the same DOM slot, re-evaluate.
  useEffect(() => {
    setRevealed(isRewardRevealed(code));
    tickRef.current = 0;
  }, [code]);

  const reveal = () => {
    if (revealed) return;
    markRevealed(code);
    setRevealed(true);
    milestoneHaptic([10, 30, 14, 30, 22]);
  };

  const onPointerMove: React.PointerEventHandler<HTMLDivElement> = (e) => {
    if (revealed || reduced) return;
    // Only count moves while the user is actively pressing (drag/swipe).
    if (e.buttons !== 1 && e.pointerType !== "touch") return;
    tickRef.current += 1;
    if (tickRef.current === 3 || tickRef.current === 8) {
      haptic([6]);
    }
    if (tickRef.current >= SCRATCH_THRESHOLD) {
      reveal();
    }
  };

  return (
    <div className={cn("relative", className)}>
      {children}
      {!revealed && (
        <div
          role="button"
          tabIndex={0}
          aria-label={
            label
              ? `Reveal reward code for ${label}`
              : "Reveal reward code"
          }
          onPointerMove={onPointerMove}
          onClick={() => {
            // Reduced-motion path: instant reveal. Full motion: tap also
            // works as an accessible fallback if swipe isn't possible.
            if (reduced) reveal();
            else if (tickRef.current === 0) {
              // First plain tap nudges the user — second tap reveals.
              tickRef.current = SCRATCH_THRESHOLD - 1;
              haptic([8]);
            } else {
              reveal();
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              reveal();
            }
          }}
          className={cn(
            "absolute inset-0 z-10 cursor-pointer select-none overflow-hidden rounded-2xl",
            "border border-gold/70 text-onyx",
            "flex items-center justify-center gap-2 px-3 text-center",
          )}
          style={{
            background:
              "linear-gradient(135deg, oklch(0.88 0.13 84) 0%, oklch(0.78 0.16 78) 40%, oklch(0.92 0.10 92) 70%, oklch(0.78 0.16 78) 100%)",
            boxShadow:
              "inset 0 0 0 1px oklch(0.96 0.06 96 / 0.6), 0 8px 24px -10px oklch(0.78 0.16 78 / 0.7)",
          }}
        >
          {/* Subtle one-shot shimmer (no infinite loop — motion policy). */}
          {!reduced && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2"
              style={{
                background:
                  "linear-gradient(115deg, transparent 0%, oklch(1 0 0 / 0.55) 50%, transparent 100%)",
                animation: "scratch-shine 1.6s ease-out 1 both",
              }}
            />
          )}
          <Sparkles className="h-3.5 w-3.5 text-onyx/80" />
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.28em] text-onyx/90">
            {reduced ? "Tap to reveal" : "Swipe to reveal"}
          </span>
          <style>{`
            @keyframes scratch-shine {
              0% { transform: translateX(0%); opacity: 0; }
              20% { opacity: 1; }
              100% { transform: translateX(420%); opacity: 0; }
            }
          `}</style>
        </div>
      )}
    </div>
  );
}
