import * as React from "react";
import QRCode from "qrcode";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  BookOpen,
  Download,
  ExternalLink,
  Copy,
  Check,
  Eye,
  EyeOff,
  MessageCircle,
  Clock,
  QrCode as QrIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AsyncButton } from "@/components/ui/async-button";
import {
  canPreviewInDigitalReader,
  DigitalReaderModal,
  type DigitalReaderItem,
} from "@/components/store/DigitalReaderModal";
import { listOrderLicenseItems, revealOrderLicenseCode } from "@/lib/orders.functions";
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
  isFreeOrder?: boolean;
  /** Presentation only. The caller must establish confirmed free download-only fulfillment. */
  showReceiptQr?: boolean;
  status: string;
  /** Client cache scope only. The server always resolves the real caller from the request token. */
  viewerKey?: string | null;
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
  isFreeOrder = false,
  showReceiptQr = true,
  status,
  viewerKey = null,
  whatsappNumber,
  ownerSla,
  items = [],
  isGuest = false,
}: DigitalDeliveryCardProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [licenseItemsState, setLicenseItemsState] = React.useState<{
    contextKey: string;
    items: DigitalItemDelivery[];
  }>({ contextKey: "", items: [] });
  const [licenseListState, setLicenseListState] = React.useState<"idle" | "loading" | "ready" | "error">("idle");
  const [revealedCodes, setRevealedCodes] = React.useState<Record<string, { contextKey: string; codes: string[] }>>({});
  const [blurredCodes, setBlurredCodes] = React.useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [loadingCodes, setLoadingCodes] = React.useState<Record<string, string>>({});
  const [readerItem, setReaderItem] = React.useState<DigitalReaderItem | null>(null);

  const listLicenseItemsFn = useServerFn(listOrderLicenseItems);
  const revealCodeFn = useServerFn(revealOrderLicenseCode);
  const listLicenseItemsFnRef = React.useRef(listLicenseItemsFn);
  const revealCodeFnRef = React.useRef(revealCodeFn);
  listLicenseItemsFnRef.current = listLicenseItemsFn;
  revealCodeFnRef.current = revealCodeFn;

  const receiptContextKey = `${orderId}\u0000${viewerKey ?? ""}\u0000${guestToken ?? ""}\u0000${isPaid ? "paid" : "unpaid"}\u0000${status}`;
  const receiptContextRef = React.useRef({ key: receiptContextKey, epoch: 0 });
  if (receiptContextRef.current.key !== receiptContextKey) {
    receiptContextRef.current = {
      key: receiptContextKey,
      epoch: receiptContextRef.current.epoch + 1,
    };
  }
  // Include an epoch so a request from an earlier visit to the same account
  // cannot become current again after a fast account switch back.
  const requestContextKey = `${receiptContextRef.current.epoch}\u0000${receiptContextKey}`;
  const licenseItems = licenseItemsState.contextKey === requestContextKey ? licenseItemsState.items : [];
  // Render-time invalidation makes an old response fail closed as soon as the
  // receipt switches owner, token, order, or payment state.
  const currentContextKeyRef = React.useRef(requestContextKey);
  currentContextKeyRef.current = requestContextKey;
  const listRequestIdRef = React.useRef(0);
  const inFlightRevealRef = React.useRef(new Set<string>());

  const reloadLicenseItems = React.useCallback(async () => {
    if (!isPaid || (!viewerKey && !guestToken)) {
      setLicenseItemsState({ contextKey: requestContextKey, items: [] });
      setLicenseListState("idle");
      return;
    }

    const requestId = ++listRequestIdRef.current;
    const requestContextKeyAtStart = requestContextKey;
    setLicenseListState("loading");
    try {
      const result = await listLicenseItemsFnRef.current({
        data: { order_id: orderId, ...(guestToken ? { guest_token: guestToken } : {}) },
      });
      if (
        currentContextKeyRef.current !== requestContextKeyAtStart ||
        listRequestIdRef.current !== requestId
      ) return;

      if (!Array.isArray(result?.items)) throw new Error("license_items_unavailable");
      const nextItems = result.items.map((item) => {
        if (
          !item ||
          typeof item.entitlement_id !== "string" ||
          typeof item.title !== "string" ||
          (item.status !== "active" && item.status !== "awaiting_code")
        ) throw new Error("license_items_unavailable");
        return {
          entitlement_id: item.entitlement_id,
          title: item.title,
          digital_type: "license_code" as const,
          license_status: item.status,
        };
      });
      setLicenseItemsState({ contextKey: requestContextKeyAtStart, items: nextItems });
      setLicenseListState("ready");
    } catch {
      if (
        currentContextKeyRef.current !== requestContextKeyAtStart ||
        listRequestIdRef.current !== requestId
      ) return;
      setLicenseItemsState({ contextKey: requestContextKeyAtStart, items: [] });
      setLicenseListState("error");
    }
  }, [guestToken, isPaid, orderId, requestContextKey, viewerKey]);

  React.useEffect(() => {
    setRevealedCodes({});
    setBlurredCodes({});
    setLoadingCodes({});
    setCopiedId(null);
    setLicenseItemsState({ contextKey: requestContextKey, items: [] });
    setLicenseListState("idle");
  }, [requestContextKey]);

  React.useEffect(() => {
    if (!isPaid || (!viewerKey && !guestToken)) {
      setLicenseItemsState({ contextKey: requestContextKey, items: [] });
      setLicenseListState("idle");
      return;
    }

    void reloadLicenseItems();
    return () => {
      listRequestIdRef.current += 1;
    };
  }, [guestToken, isPaid, reloadLicenseItems, viewerKey]);

  // Render tracking QR canvas
  React.useEffect(() => {
    if (!showReceiptQr || !canvasRef.current || !orderId) return;
    const trackingUrl = `https://ilwirsports.app/checkout/success?order_id=${encodeURIComponent(orderId)}${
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
  }, [orderId, guestToken, showReceiptQr]);

  const handleRevealCode = async (entitlementId: string) => {
    if (!isPaid || (!viewerKey && !guestToken)) return;
    const item = licenseItems.find((entry) =>
      entry.entitlement_id === entitlementId && entry.license_status === "active",
    );
    if (!item) return;

    const requestContextKeyAtStart = requestContextKey;
    const revealed = revealedCodes[entitlementId];
    if (revealed?.contextKey === requestContextKeyAtStart) {
      setBlurredCodes((prev) => ({ ...prev, [entitlementId]: !prev[entitlementId] }));
      return;
    }

    const inFlightKey = `${requestContextKeyAtStart}\u0000${entitlementId}`;
    if (inFlightRevealRef.current.has(inFlightKey)) return;
    inFlightRevealRef.current.add(inFlightKey);

    try {
      setLoadingCodes((prev) => ({ ...prev, [entitlementId]: requestContextKeyAtStart }));
      const res = await revealCodeFnRef.current({
        data: {
          entitlement_id: entitlementId,
          guest_token: guestToken ?? undefined,
        },
      });

      if (currentContextKeyRef.current !== requestContextKeyAtStart) return;

      if (
        res?.status === "awaiting_code" &&
        Number.isInteger(res.required_count) &&
        res.required_count > 0 &&
        Number.isInteger(res.allocated_count) &&
        res.allocated_count >= 0 &&
        res.allocated_count < res.required_count &&
        res.license_code === null &&
        Array.isArray(res.license_codes) &&
        res.license_codes.length === 0
      ) {
        setLicenseItemsState((prev) => prev.contextKey === requestContextKeyAtStart
          ? {
              ...prev,
              items: prev.items.map((entry) =>
                entry.entitlement_id === entitlementId
                  ? { ...entry, license_status: "awaiting_code" }
                  : entry,
              ),
            }
          : prev,
        );
        toast.info("Your license code is being prepared. Please check back shortly.");
        return;
      }

      const codes = res?.license_codes;
      if (
        res?.status === "active" &&
        Array.isArray(codes) &&
        Number.isInteger(res.required_count) &&
        res.required_count > 0 &&
        Number.isInteger(res.allocated_count) &&
        res.allocated_count === res.required_count &&
        codes.length === res.required_count &&
        codes.every((code: unknown) => typeof code === "string" && code.length > 0) &&
        new Set(codes).size === codes.length &&
        res.license_code === codes[0]
      ) {
        setRevealedCodes((prev) => ({
          ...prev,
          [entitlementId]: { contextKey: requestContextKeyAtStart, codes },
        }));
        setBlurredCodes((prev) => ({ ...prev, [entitlementId]: false }));
      } else {
        toast.error("Unable to reveal code at this time.");
      }
    } catch (err: unknown) {
      if (currentContextKeyRef.current === requestContextKeyAtStart) {
        toast.error(err instanceof Error && err.message ? err.message : "Error revealing code");
      }
    } finally {
      inFlightRevealRef.current.delete(inFlightKey);
      if (currentContextKeyRef.current === requestContextKeyAtStart) {
        setLoadingCodes((prev) => {
          const next = { ...prev };
          delete next[entitlementId];
          return next;
        });
      }
    }
  };

  const copyToClipboard = (text: string, id: string, contextKey: string) => {
    navigator.clipboard.writeText(text).then(
      () => {
        if (currentContextKeyRef.current !== contextKey) return;
        setCopiedId(id);
        toast.success("License code copied!");
        setTimeout(() => setCopiedId(null), 2000);
      },
      () => {
        if (currentContextKeyRef.current === contextKey) toast.error("Failed to copy code");
      },
    );
  };

  const isReview = status === "pending_review" || status === "submitted";
  // Only a real, owner-configured number can open a chat. Without one, the
  // honest destination is the support page — never a placeholder number.
  const inquiry = whatsappOrderInquiry(whatsappNumber, orderId);
  const displayItems = [
    ...(items ?? []).filter((item) => item.digital_type !== "license_code"),
    ...licenseItems,
  ];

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
              <span className="size-1.5 rounded-full bg-emerald-400" />
              {isFreeOrder ? "Free access confirmed" : "Paid & Active"}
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

      {/* Paid, mixed and uncertain receipts retain the QR. A confirmed free download already has library/receipt access. */}
      {showReceiptQr && <div data-testid="secure-receipt-qr" className="flex items-center gap-4 rounded-xl border border-border/50 bg-[#0B0E14] p-3">
        <div className="size-[90px] shrink-0 overflow-hidden rounded-lg bg-white p-1">
          <canvas ref={canvasRef} className="size-full" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-pearl">
            <QrIcon className="size-4 text-emerald-400" />
            <span>Secure receipt QR</span>
          </div>
          <p className="text-[11px] text-mist leading-relaxed">
            Scan to open your secure order receipt. Sign-in or receipt authorization may be required.
          </p>
        </div>
      </div>}

      {/* Digital entitlements delivery list */}
      {isPaid && licenseListState === "loading" && (
        <p role="status" className="text-xs text-mist">Loading license details…</p>
      )}
      {isPaid && licenseListState === "error" && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-100">
          <span>License details are unavailable. Check your receipt link or retry.</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void reloadLicenseItems()}
            className="min-h-9 shrink-0"
          >
            Retry
          </Button>
        </div>
      )}
      {isPaid && licenseListState === "idle" && !viewerKey && !guestToken && (
        <p role="status" className="text-xs text-mist">
          Sign in to the purchasing account or open the guest receipt link to view license access.
        </p>
      )}
      {displayItems.length > 0 && (
        <div className="space-y-3 pt-2">
          <p className="text-xs font-bold uppercase tracking-wider text-mist">
            Digital Items & Access
          </p>
          <div className="space-y-2">
            {displayItems.map((item, idx) => {
              const key = item.entitlement_id ?? `item-${idx}`;
              const revealedEntry = revealedCodes[key];
              const revealedLicenseCodes =
                revealedEntry?.contextKey === requestContextKey && isPaid ? revealedEntry.codes : [];
              const isRevealed = revealedLicenseCodes.length > 0;
              const isBlurred = blurredCodes[key] ?? true;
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
                      ) : isLicense && item.license_status === "awaiting_code" ? (
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <span role="status" className="text-[11px] font-medium text-amber-300">
                            Codes are being prepared
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={licenseListState === "loading"}
                            onClick={() => void reloadLicenseItems()}
                            className="min-h-9 border-amber-400/40 text-amber-300"
                          >
                            Check again
                          </Button>
                        </div>
                      ) : isLicense && item.license_status === "active" && item.entitlement_id ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={loadingCodes[key] === requestContextKey}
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
                          {isRevealed
                            ? isBlurred
                              ? "Show Codes"
                              : "Hide Codes"
                            : "Reveal Codes"}
                        </Button>
                      ) : isLicense ? (
                        <span className="text-[11px] font-medium text-mist">License access unavailable</span>
                      ) : item.download_url || guestToken ? (
                        (() => {
                          const resolvedDownloadUrl =
                            item.download_url ??
                            `/api/store/download/${item.entitlement_id}?token=${encodeURIComponent(
                              guestToken ?? "",
                            )}`;
                          const previewable = canPreviewInDigitalReader(
                            item.digital_type,
                            resolvedDownloadUrl,
                          );
                          return (
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {previewable && (
                                <button
                                  type="button"
                                  data-testid={`digital-read-btn-${key}`}
                                  onClick={() =>
                                    setReaderItem({
                                      title: item.title,
                                      digitalType: item.digital_type,
                                      previewUrl: resolvedDownloadUrl,
                                      downloadUrl: resolvedDownloadUrl,
                                    })
                                  }
                                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-pearl transition hover:bg-emerald-500/20"
                                >
                                  <BookOpen className="size-3.5 text-emerald-400" />
                                  Read
                                </button>
                              )}
                              <a
                                href={resolvedDownloadUrl}
                                download
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:from-emerald-500 hover:to-teal-500"
                              >
                                <Download className="size-3.5" />
                                Download
                              </a>
                            </div>
                          );
                        })()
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
                    <div className="space-y-2" aria-label="Revealed license codes">
                      {revealedLicenseCodes.map((code, codeIndex) => {
                        const codeKey = `${key}:${codeIndex}`;
                        return (
                          <div
                            key={codeKey}
                            className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-[#0B0E14] p-2.5"
                          >
                            <code
                              className={`select-all font-mono text-sm font-bold tracking-widest text-amber-300 transition-all ${
                                isBlurred ? "blur-sm select-none" : ""
                              }`}
                            >
                              {code}
                            </code>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => copyToClipboard(code, codeKey, requestContextKey)}
                              className="size-8 p-0 text-mist hover:text-pearl"
                              title={`Copy license code ${codeIndex + 1}`}
                              aria-label={`Copy license code ${codeIndex + 1}`}
                            >
                              {copiedId === codeKey ? (
                                <Check className="size-4 text-emerald-400" />
                              ) : (
                                <Copy className="size-4" />
                              )}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Keep guest access on the token-authorized receipt flow. */}
      {isGuest && (
        <div
          data-testid="guest-order-access-note"
          className="rounded-xl border border-gold/30 bg-gold/5 p-4 space-y-2"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <QrIcon className="size-4" />
            <span>Secure guest access</span>
          </div>
          <p className="text-xs text-mist leading-relaxed">
            This receipt link provides access to your guest order and downloads. For account sign-in,
            use the “Resend sign-in magic link” action on this receipt; it does not claim the order.
          </p>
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

      <DigitalReaderModal item={readerItem} onClose={() => setReaderItem(null)} />
    </div>
  );
}
