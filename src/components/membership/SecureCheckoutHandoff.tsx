/**
 * SecureCheckoutHandoff — full-screen "Opening secure checkout…" overlay
 * shown the moment a user starts a membership upgrade. Makes the brief
 * redirect to HitPay's hosted recurring-billing page feel like an
 * intentional secure step, not a yank-out.
 *
 * ILWIR luxury skin: obsidian + emerald + gold; subtle motion;
 * reduced-motion safe (the spinner ring stops moving when the user
 * prefers reduced motion — only an opacity pulse remains).
 *
 * Caller mounts this for ~600-1200ms while server-side checkout
 * provisioning completes, then sets window.location.href to the
 * provider URL.
 */
import { ShieldCheck, Lock } from "lucide-react";

export function SecureCheckoutHandoff({
  tierLabel,
  cycleLabel,
}: {
  tierLabel: string;
  cycleLabel: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] grid place-items-center bg-[#05070a]/95 backdrop-blur-md"
    >
      <div className="w-full max-w-sm px-6 text-center">
        {/* Ring — emerald glow w/ gold inner. Reduced-motion: no spin. */}
        <div className="relative mx-auto mb-6 grid size-20 place-items-center">
          <div
            className="absolute inset-0 rounded-full border-2 border-emerald-glow/30 border-t-emerald-glow motion-safe:animate-spin"
            style={{ animationDuration: "1.6s" }}
            aria-hidden
          />
          <div className="absolute inset-2 rounded-full border border-amber-300/30" aria-hidden />
          <ShieldCheck className="size-7 text-emerald-glow" aria-hidden />
        </div>

        <p className="text-[10px] uppercase tracking-[0.32em] text-emerald-glow">
          Secure handoff
        </p>
        <h2 className="font-display mt-2 text-xl font-bold text-pearl">
          Opening secure checkout…
        </h2>
        <p className="mt-2 text-[12px] leading-relaxed text-mist">
          Continuing your <span className="text-amber-200 font-semibold">{tierLabel}</span>{" "}
          <span className="text-pearl/80">({cycleLabel})</span> subscription on
          our PCI-compliant payment partner. You'll return to ILWIR the moment
          it's done.
        </p>

        <div className="mx-auto mt-5 inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/30 bg-emerald-glow/[0.06] px-3 py-1 text-[10px] text-emerald-glow">
          <Lock className="size-3" /> Encrypted · 3-D Secure · Bank-grade
        </div>

        {/* Subtle, intentional pulse — opacity only so reduced-motion users still see it. */}
        <div className="mt-6 flex items-center justify-center gap-1.5" aria-hidden>
          <span className="size-1.5 rounded-full bg-emerald-glow/70 motion-safe:animate-pulse" />
          <span
            className="size-1.5 rounded-full bg-emerald-glow/40 motion-safe:animate-pulse"
            style={{ animationDelay: "200ms" }}
          />
          <span
            className="size-1.5 rounded-full bg-emerald-glow/20 motion-safe:animate-pulse"
            style={{ animationDelay: "400ms" }}
          />
        </div>
      </div>
    </div>
  );
}
