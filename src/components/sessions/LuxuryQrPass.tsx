/**
 * LuxuryQrPass — premium emerald-and-gold pass with scan-line, glow,
 * and anti-screenshot protections (visible watermark + screen-capture hint).
 */
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { motion } from "framer-motion";
import { Shield, Sparkles } from "lucide-react";

type Props = {
  url: string;
  title: string;
  subtitle?: string;
  holder?: string;
  /** Per-participant Reference ID (e.g. `KB-0607-K7QM`). Surfaced on the
   *  pass face so participants can quote it during payment approval. */
  referenceId?: string | null;
  size?: number;
};

export function LuxuryQrPass({
  url,
  title,
  subtitle,
  holder,
  referenceId,
  size = 280,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, url, {
      width: size,
      margin: 1,
      color: { dark: "#0a0a0a", light: "#ffffff" },
      errorCorrectionLevel: "H",
    });
  }, [url, size]);

  // Tick once a second so the watermark feels alive (and screenshots reveal staleness)
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const stamp = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit", hour12: true,
    second: "2-digit",
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
      className="relative mx-auto w-full max-w-[360px] select-none"
    >
      {/* Outer aura */}
      <div className="aura-emerald rounded-[32px]">
        <div
          className="relative overflow-hidden rounded-[32px] border border-[var(--border-active-gold)] p-5"
          style={{
            background:
              "linear-gradient(160deg, oklch(0.18 0.02 160) 0%, oklch(0.10 0.01 160) 60%, oklch(0.07 0 0) 100%)",
          }}
        >
          {/* Gold shimmer sweep */}
          <div className="pointer-events-none absolute inset-0 shimmer-bar opacity-50" />

          {/* Header */}
          <div className="relative flex items-start justify-between">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.32em] text-gold">
                ILWIR · Verified Pass
              </p>
              <h2 className="mt-1 font-display text-lg font-bold leading-tight text-pearl">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-[11px] text-mist">{subtitle}</p>
              )}
              {referenceId && (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-active-gold)]/70 bg-black/40 px-2.5 py-1">
                  <span className="text-[8px] font-bold uppercase tracking-[0.28em] text-gold/80">
                    Ref
                  </span>
                  <span className="font-mono text-[11px] font-semibold tracking-[0.18em] text-pearl">
                    {referenceId}
                  </span>
                </div>
              )}
            </div>
            <div className="grid h-9 w-9 place-items-center rounded-full border border-[var(--border-active-gold)] bg-black/40 text-gold">
              <Sparkles className="h-4 w-4" />
            </div>
          </div>

          {/* QR with scan-line overlay + anti-screenshot watermark */}
          <div className="relative mt-5">
            <div className="scan-line-overlay rounded-2xl">
              <div className="qr-anti-screenshot relative rounded-2xl bg-pearl p-4 shadow-elegant">
                <canvas
                  ref={canvasRef}
                  width={size}
                  height={size}
                  className="block h-auto w-full"
                />
                {/* Diagonal watermark — visible on screenshots, harder to forge */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  style={{
                    transform: "rotate(-22deg)",
                    mixBlendMode: "multiply",
                  }}
                >
                  <span className="font-display text-[34px] font-black uppercase tracking-[0.35em] text-emerald-core/15">
                    ILWIR
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Footer chips */}
          <div className="relative mt-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 rounded-full border border-emerald-core/30 bg-black/30 px-3 py-1.5">
              <span className="relative grid h-2 w-2 place-items-center">
                <span className="absolute inset-0 animate-ping rounded-full bg-emerald-core/60" />
                <span className="h-2 w-2 rounded-full bg-emerald-glow" />
              </span>
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                Live
              </span>
            </div>
            <p className="font-mono text-[11px] tracking-wider text-mist">
              {stamp}
            </p>
            {holder && (
              <p className="truncate text-right text-[11px] font-semibold text-pearl">
                {holder}
              </p>
            )}
          </div>

          {/* Anti-screenshot hint */}
          <div className="relative mt-4 flex items-center gap-2 rounded-xl border border-border/60 bg-black/30 px-3 py-2">
            <Shield className="h-3.5 w-3.5 shrink-0 text-gold" />
            <p className="text-[10px] leading-snug text-mist">
              Screenshots show a watermark and stale time. Scan from the live
              app for instant check-in.
            </p>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
