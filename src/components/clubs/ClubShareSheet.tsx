/**
 * ClubShareSheet — unified premium club share surface.
 *
 * Every surface here (copy link, native share, WhatsApp body, QR canvas)
 * routes through `shareUrl.club()` so the URL is always the canonical
 * `https://ilwirsports.app/club/<slug>` — never `window.location.origin`,
 * never a raw club UUID when a slug exists, never a `?invite=` query.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { Copy, Share2, X, QrCode, Check } from "lucide-react";
import { shareUrl } from "@/lib/routes";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";

type Props = {
  club: { id: string; slug?: string | null; name: string };
  onClose: () => void;
};

export function ClubShareSheet({ club, onClose }: Props) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);

  // Always canonical: prefer slug, fall back to id. NEVER window.location.origin.
  const url = useMemo(() => shareUrl.club(club.slug?.trim() || club.id), [club.slug, club.id]);

  const message = useMemo(
    () => t("clubs.share.message", { name: club.name, url }),
    [club.name, t, url],
  );

  useEffect(() => {
    if (!canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, url, {
      width: 224,
      margin: 1,
      errorCorrectionLevel: "H",
      color: { dark: "#06120d", light: "#ffffff" },
    }).catch(() => {});
  }, [url]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success(t("clubs.share.linkCopied"));
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error(t("clubs.share.copyFailed"));
    }
  }

  async function nativeShare() {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: club.name, text: message, url });
        return;
      } catch {
        /* user cancelled */
      }
    }
    copy();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("clubs.share.shareClub", { name: club.name })}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-t-3xl border border-border bg-card p-6 shadow-elegant sm:rounded-3xl"
      >
        <button
          onClick={onClose}
          aria-label={t("clubs.actions.close")}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full border border-border text-mist"
        >
          <X className="h-4 w-4" />
        </button>

        <p className="text-[10px] font-bold uppercase tracking-[0.32em] text-gold">
          {t("clubs.share.inviteLabel")}
        </p>
        <h2 className="mt-1 font-display text-xl font-bold text-pearl">{club.name}</h2>

        <div className="mt-5 grid place-items-center rounded-2xl border border-emerald-core/40 bg-gradient-to-br from-emerald-core/10 via-transparent to-gold/10 p-4">
          <div className="rounded-xl bg-white p-3">
            <canvas
              ref={canvasRef}
              width={224}
              height={224}
              aria-label={t("clubs.share.qrLabel", { name: club.name })}
              data-testid="club-share-qr"
              data-share-url={url}
            />
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
            <QrCode className="h-3 w-3" /> {t("clubs.share.scanToJoin")}
          </p>
        </div>

        <div className="mt-4 rounded-xl border border-border bg-background/60 px-3 py-2.5">
          <p data-testid="club-share-url" className="truncate font-mono text-[12px] text-mist">
            {url}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            onClick={copy}
            className="flex items-center justify-center gap-2 rounded-full border border-border bg-background py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-pearl"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? t("clubs.share.copied") : t("clubs.share.copyLink")}
          </button>
          <button
            onClick={nativeShare}
            className="flex items-center justify-center gap-2 rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
          >
            <Share2 className="h-3.5 w-3.5" /> {t("clubs.share.share")}
          </button>
        </div>

        <p className="mt-4 text-center text-[10px] text-mist">{t("clubs.share.noEgo")}</p>
      </div>
    </div>
  );
}
