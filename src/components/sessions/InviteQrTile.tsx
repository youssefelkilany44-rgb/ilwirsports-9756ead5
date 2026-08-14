/**
 * Compact, premium QR for a single invite token.
 * - Renders the QR via the `qrcode` lib onto a canvas.
 * - When the invite is revoked or expired, the QR is visually deactivated
 *   (greyscale + blur + "INACTIVE" overlay) so it cannot be scanned by mistake.
 *   The redeem RPC (`redeem_session_invite`) is the authoritative gate — this
 *   client deactivation is a UX safeguard layered on top.
 */
import { useEffect, useRef } from "react";
import QRCode from "qrcode";
import { Lock } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type Props = {
  url: string;
  state: "active" | "expired" | "revoked";
  size?: number;
  label?: string;
};

export function InviteQrTile({ url, state, size = 132, label }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inactive = state !== "active";

  useEffect(() => {
    if (!canvasRef.current || !url) return;
    QRCode.toCanvas(canvasRef.current, url, {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: inactive ? "#3a4a44" : "#06120d",
        light: "#00000000",
      },
    }).catch(() => {});
  }, [url, size, inactive]);

  const tooltip = inactive
    ? state === "expired"
      ? "This QR is expired. The server will reject any scan — request a fresh link from the host."
      : "This QR has been revoked. The server will reject any scan — request a fresh link from the host."
    : "Scan to join. The server re-checks validity at redemption time.";

  return (
    <div className="relative" title={tooltip}>
      <div
        data-testid="invite-qr-frame"
        data-state={state}
        data-inactive={inactive ? "true" : "false"}
        className={`relative grid place-items-center rounded-2xl border p-2.5 transition-all ${
          inactive
            ? "border-mist/20 bg-mist/5"
            : "border-emerald-core/40 bg-gradient-to-br from-emerald-core/15 via-emerald-core/5 to-gold/10 shadow-[0_0_18px_-6px_rgba(16,185,129,0.65)]"
        }`}
      >
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          data-testid="invite-qr-canvas"
          className={`rounded-lg transition-all ${
            inactive ? "opacity-40 blur-[1.5px] grayscale" : ""
          }`}
          aria-label={label ?? "Invite QR code"}
          aria-disabled={inactive}
          role="img"
        />
        {inactive && (
          <div
            data-testid="invite-qr-inactive-overlay"
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center rounded-2xl bg-background/70 backdrop-blur-[1px]"
          >
            <Lock className="h-4 w-4 text-rose-300" />
            <span className="mt-1 text-[8.5px] font-black uppercase tracking-[0.28em] text-rose-300">
              {state === "expired" ? "Expired" : "Revoked"}
            </span>
            <span className="sr-only">
              This invite QR is {state}. The server will refuse to redeem it.
            </span>
          </div>
        )}
        {!inactive && (
          <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full border border-emerald-core/50 bg-background text-emerald-glow">
            <DiamondIcon className="h-2.5 w-2.5" />
          </span>
        )}
      </div>
      {label && (
        <p
          className={`mt-1.5 text-center text-[8.5px] font-bold uppercase tracking-[0.22em] ${
            inactive ? "text-mist/60" : "text-emerald-glow/80"
          }`}
        >
          {label}
        </p>
      )}
      {inactive && (
        <p className="mt-1 text-center text-[9px] leading-tight text-mist/70">
          Disabled — server enforces validity at redeem time
        </p>
      )}
    </div>
  );
}
