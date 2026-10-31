import * as React from "react";
import QRCode from "qrcode";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Download,
  ExternalLink,
  Copy,
  Check,
  Eye,
  EyeOff,
  MessageCircle,
  UserPlus,
  Clock,
  QrCode as QrIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AsyncButton } from "@/components/ui/async-button";
import { revealOrderLicenseCode } from "@/lib/orders.functions";
import { openWhatsAppChat } from "@/lib/external-open";
import { whatsappOrderInquiry } from "@/lib/store/order-contact";

export interface DigitalItemDelivery {
  entitlement_id?: string;
  product_id?: string;
  title: string;
  digital_type?:
    | "pdf"
    | "ebook"
    | "audio"
    | "video"
    | "template"
    | "font"
    | "preset"
    | "bundle"
    | "external_link"
    | "license_code"
    | "photo_pack"
    | string;
  download_url?: string | null;
  external_url?: string | null;
  license_status?: string | null;
  downloads_left?: number | null;
}

export interface DigitalDeliveryCardProps {
  orderId: string;
  guestToken?: string | null;
  isPaid: boolean;
  status: string;
  whatsappNumber?: string | null;
  /** Real owner-published review window, e.g. "2 hours". Never invented. */
  ownerSla?: string | null;
  items?: DigitalItemDelivery[];
  isGuest?: boolean;
}

export function DigitalDeliveryCard({
  orderId,
  guestToken,
  isPaid,
  status,
  whatsappNumber,
  ownerSla,
  items = [],
  isGuest = false,
}: DigitalDeliveryCardProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [revealedCodes, setRevealedCodes] = React.useState<Record<string, string>>({});
  const [blurredCodes, setBlurredCodes] = React.useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [loadingCodes, setLoadingCodes] = React.useState<Record<string, boolean>>({});

  const revealCodeFn = useServerFn(revealOrderLicenseCode);

  // Render tracking QR canvas
  React.useEffect(() => {
    if (!canvasRef.current || !orderId) return;
    const trackingUrl = `https://ilwirsports.app/orders?id=${encodeURIComponent(orderId)}${
      guestToken ? `&token=${encodeURIComponent(guestToken)}` : ""
    }`;
    QRCode.toCanvas(canvasRef.current, trackingUrl, {
      width: 140,
      margin: 1,
      color: {
        dark: "#0B0E14",
        light: "#FFFFFF",
      },
    }).catch(() => undefined);
  }, [orderId, guestToken]);

  const handleRevealCode = async (entitlementId: string) => {
    if (revealedCodes[entitlementId]) {
      // Toggle blur
      setBlurredCodes((prev) => ({ ...prev, [entitlementId]: !prev[entitlementId] }));
      return;
    }

    try {
      setLoadingCodes((prev) => ({ ...prev, [entitlementId]: true }));
      const res = await revealCodeFn({
        data: {
          entitlement_id: entitlementId,
          guest_token: guestToken ?? undefined,
        },
      });

      if (res?.status === "awaiting_code") {
        toast.info("Your license code is being prepared. Please check back shortly.");
        return;
      }

      if (res?.license_code) {
        setRevealedCodes((prev) => ({ ...prev, [entitlementId]: res.license_code! }));
        setBlurredCodes((prev) => ({ ...prev, [entitlementId]: false }));
      } else {
        toast.error("Unable to reveal code at this time.");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error && err.message ? err.message : "Error revealing code");
    } finally {
      setLoadingCodes((prev) => ({ ...prev, [entitlementId]: false }));
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(
      () => {
        setCopiedId(id);
        toast.success("License code copied!");
        setTimeout(() => setCopiedId(null), 2000);
      },
      () => toast.error("Failed to copy code"),
    );
  };

  const isReview = status === "pending_review" || status === "submitted";
  // Only a real, owner-configured number can open a chat. Without one, the
  // honest destination is the support page — never a placeholder number.
  const inquiry = whatsappOrderInquiry(whatsappNumber, orderId);

  return (
    <div
      data-testid="digital-delivery-card"
      className="space-y-4 rounded-2xl border border-border bg-card p-5 text-pearl shadow-sm"
    >
      {/* Header with large tabular order number & live status */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-mist">
            Order Reference
          </span>
          <p className="font-mono text-xl font-bold tracking-tight text-pearl tabular-nums">
            #{orderId.slice(0, 8).toUpperCase()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isPaid ? (
            <span
              data-testid="live-order-status-chip"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-400"
            >
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Paid & Active
            </span>
          ) : isReview ? (
            <span
              data-testid="live-order-status-chip"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300"
            >
              <Clock className="size-3.5" />
              {ownerSla ? `In review — usually within ${ownerSla}` : "In review"}
            </span>
          ) : (
            <span
              data-testid="live-order-status-chip"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-mist"
            >
              {status.toUpperCase()}
            </span>
          )}
        </div>
      </div>

      {/* Tracking QR block */}
      <div className="flex items-center gap-4 rounded-xl border border-border/50 bg-[#0B0E14] p-3">
        <div className="size-[90px] shrink-0 overflow-hidden rounded-lg bg-white p-1">
          <canvas ref={canvasRef} className="size-full" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-pearl">
            <QrIcon className="size-4 text-emerald-400" />
            <span>Order Passport QR</span>
          </div>
          <p className="text-[11px] text-mist leading-relaxed">
            Scan to view receipt, check fulfillment updates, or retrieve digital keys on any device.
          </p>
        </div>
      </div>

      {/* Digital entitlements delivery list */}
      {items.length > 0 && (
        <div className="space-y-3 pt-2">
          <p className="text-xs font-bold uppercase tracking-wider text-mist">
            Digital Items & Access
          </p>
          <div className="space-y-2">
            {items.map((item, idx) => {
              const key = item.entitlement_id ?? `item-${idx}`;
              const isRevealed = Boolean(revealedCodes[key]);
              const isBlurred = blurredCodes[key] ?? true;
              const revealedCode = revealedCodes[key];
              const isLicense = item.digital_type === "license_code";
              const isExternal = item.digital_type === "external_link";

              return (
                <div
                  key={key}
                  className="rounded-xl border border-border/80 bg-background/50 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-pearl truncate">{item.title}</p>
                      <p className="text-[11px] text-mist">
                        {isLicense
                          ? "License Key / Activation Code"
                          : isExternal
                            ? "External Member Portal Access"
                            : item.digital_type?.toUpperCase() ?? "DIGITAL PRODUCT"}
                      </p>
                    </div>

                    {/* Actions once paid */}
                    {isPaid ? (
                      isExternal && item.external_url ? (
                        <a
                          href={item.external_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500"
                        >
                          <ExternalLink className="size-3.5" />
                          Open Link
                        </a>
                      ) : isLicense && item.entitlement_id ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={loadingCodes[key]}
                          onClick={() => handleRevealCode(key)}
                          className="min-h-[36px] gap-1.5 border-amber-400/40 text-amber-300 hover:bg-amber-400/10"
                        >
                          {isRevealed ? (
                            isBlurred ? (
                              <Eye className="size-3.5" />
                            ) : (
                              <EyeOff className="size-3.5" />
                            )
                          ) : (
                            <Eye className="size-3.5" />
                          )}
                          {isRevealed ? (isBlurred ? "Show Code" : "Hide") : "Reveal Code"}
                        </Button>
                      ) : item.download_url || guestToken ? (
                        <a
                          href={
                            item.download_url ??
                            `/api/store/download/${item.entitlement_id}?token=${encodeURIComponent(
                              guestToken ?? "",
                            )}`
                          }
                          download
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:from-emerald-500 hover:to-teal-500"
                        >
                          <Download className="size-3.5" />
                          Download
                        </a>
                      ) : null
                    ) : isReview ? (
                      <span className="text-[11px] font-medium text-amber-300/80">
                        Awaiting Verification
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-mist">Unpaid</span>
                    )}
                  </div>

                  {/* License code reveal box with blur-until-tap and copy button */}
                  {isLicense && isRevealed && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-[#0B0E14] p-2.5">
                      <code
                        onClick={() =>
                          setBlurredCodes((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                        className={`cursor-pointer select-all font-mono text-sm font-bold tracking-widest text-amber-300 transition-all ${
                          isBlurred ? "blur-sm select-none" : ""
                        }`}
                      >
                        {revealedCode}
                      </code>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => copyToClipboard(revealedCode, key)}
                        className="size-8 p-0 text-mist hover:text-pearl"
                        title="Copy code"
                      >
                        {copiedId === key ? (
                          <Check className="size-4 text-emerald-400" />
                        ) : (
                          <Copy className="size-4" />
                        )}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Guest claim account CTA */}
      {isGuest && (
        <div className="rounded-xl border border-gold/30 bg-gold/5 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <UserPlus className="size-4" />
            <span>Keep this order forever</span>
          </div>
          <p className="text-xs text-mist leading-relaxed">
            Create an ILWIR athlete account to link your digital entitlements, lifetime downloads, and
            Honours XP.
          </p>
          <a
            href={`/auth/signup?claim_order=${encodeURIComponent(orderId)}${
              guestToken ? `&token=${encodeURIComponent(guestToken)}` : ""
            }`}
            className="inline-flex min-h-[40px] w-full items-center justify-center rounded-lg bg-gradient-gold px-4 py-2 text-xs font-bold uppercase tracking-wider text-onyx shadow-sm"
          >
            Create account to keep this order
          </a>
        </div>
      )}

      {/* Support: a real WhatsApp chat when the owner has published a number,
          otherwise the support page. No placeholder number, ever. */}
      <div className="pt-2">
        {inquiry ? (
          <Button
            variant="outline"
            className="min-h-11 w-full gap-2 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10"
            onClick={() => openWhatsAppChat(inquiry, { context: "order_support" })}
          >
            <MessageCircle className="size-4" aria-hidden />
            WhatsApp Support for Order #{orderId.slice(0, 8).toUpperCase()}
          </Button>
        ) : (
          <Button
            asChild
            variant="outline"
            className="min-h-11 w-full gap-2 border-border text-mist hover:text-pearl"
          >
            <Link to="/contact">
              <MessageCircle className="size-4" aria-hidden />
              Contact support about this order
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
