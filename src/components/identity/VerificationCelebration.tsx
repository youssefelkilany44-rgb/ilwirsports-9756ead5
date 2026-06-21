/**
 * VerificationCelebration — one-shot, 3-second modal that fires the first
 * time a user opens ILWIR after earning their blue tick. Reduced-motion
 * users get a static gold-bordered card (no scale/glow animation), still
 * auto-dismisses at 3s. Sealing the celebration is the caller's job
 * (VerificationCelebrationHost) — this component owns visuals only.
 */
import { useEffect } from "react";
import { VerifiedTick } from "./VerifiedTick";
import type { VerificationTrigger } from "@/lib/verification.functions";

const COPY: Record<VerificationTrigger, string> = {
  qr_checkin: "Your first real check-in unlocked it.",
  host_confirm: "Hosting a real session unlocked it.",
  first_session: "Your first real session unlocked it.",
  manual: "ILWIR has verified your account.",
};

export function VerificationCelebration({
  open,
  trigger = "manual",
  onDone,
}: {
  open: boolean;
  trigger?: VerificationTrigger;
  onDone?: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate?.([30, 40, 80]);
    }
    const t = setTimeout(() => onDone?.(), 3000);
    return () => clearTimeout(t);
  }, [open, onDone]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="You are verified"
      className="fixed inset-0 z-[80] grid place-items-center bg-onyx/85 backdrop-blur-md px-6 animate-fade-in"
      onClick={onDone}
    >
      <div
        className="relative w-full max-w-sm rounded-3xl border border-[#1DA1F2]/40 bg-card/95 p-6 text-center shadow-[0_0_40px_-8px_rgba(29,161,242,0.55)] motion-safe:animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[#1DA1F2]/15 ring-2 ring-[#1DA1F2]/40">
          <VerifiedTick size="lg" />
        </div>
        <h2 className="text-xl font-bold tracking-tight text-pearl">
          You&apos;re Verified
        </h2>
        <p className="mt-1.5 text-sm text-mist">{COPY[trigger]}</p>
        <p className="mt-3 text-[11px] uppercase tracking-[0.18em] text-[#1DA1F2]">
          ILWIR Blue Tick
        </p>
      </div>
    </div>
  );
}
