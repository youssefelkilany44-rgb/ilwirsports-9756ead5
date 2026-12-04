/**
 * R173 — Shopee-inspired Obsidian + Gold Product Share Sheet.
 * Row 1: WhatsApp FIRST (#25D366), Facebook, Telegram, X, System Share.
 * Row 2: Copy Message, Copy Link (at the end) — 44px touch targets & RTL safe.
 */
import { useState } from "react";
import { Check, Copy, Link2, MessageCircle, Send, Share2 } from "lucide-react";
import { toast } from "sonner";
import { PremiumSheet } from "@/components/ui/ilwir/PremiumSheet";
import { openExternal } from "@/lib/external-open";
import { track } from "@/lib/analytics";

export interface ProductShareSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  slug: string;
  priceLabel: string;
  imageUrl?: string | null;
  isFree?: boolean;
}

export function ProductShareSheet({
  open,
  onClose,
  title,
  slug,
  priceLabel,
  imageUrl,
  isFree = false,
}: ProductShareSheetProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);

  const baseUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/product/${slug}`
      : `https://ilwirsports.app/product/${slug}`;

  const withUtm = (source: string) =>
    `${baseUrl}?utm_source=${encodeURIComponent(source)}&utm_medium=share`;

  const shareText = isFree
    ? `${title} — FREE on ILWIR SPORTS`
    : `${title} (${priceLabel}) — ILWIR SPORTS`;

  const shareWhatsapp = () => {
    const url = withUtm("whatsapp");
    track("product_share", { slug, channel: "whatsapp" });
    openExternal(`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${url}`)}`);
  };

  const shareFacebook = () => {
    const url = withUtm("facebook");
    track("product_share", { slug, channel: "facebook" });
    openExternal(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`);
  };

  const shareTelegram = () => {
    const url = withUtm("telegram");
    track("product_share", { slug, channel: "telegram" });
    openExternal(
      `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`,
    );
  };

  const shareX = () => {
    const url = withUtm("x");
    track("product_share", { slug, channel: "x" });
    openExternal(
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`,
    );
  };

  const shareNative = async () => {
    const url = withUtm("system");
    track("product_share", { slug, channel: "system" });
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: shareText, url });
        return;
      } catch {
        /* user cancelled */
      }
    }
    await copyLink();
  };

  const copyCaption = async () => {
    const text = `${shareText}\n${withUtm("caption")}`;
    track("product_share", { slug, channel: "copy_caption" });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCaption(true);
      toast.success("Caption copied");
      window.setTimeout(() => setCopiedCaption(false), 1800);
    } catch {
      toast.error("Could not copy caption");
    }
  };

  const copyLink = async () => {
    const url = withUtm("copy_link");
    track("product_share", { slug, channel: "copy_link" });
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      toast.success("Link copied");
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      toast.error("Could not copy link");
    }
  };

  return (
    <PremiumSheet
      open={open}
      onClose={onClose}
      eyebrow="ILWIR SPORTS"
      title="Share product"
      tone="gold"
    >
      <div className="space-y-4" data-testid="product-share-sheet">
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card/70 p-3">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={title}
              width={56}
              height={56}
              className="h-14 w-14 shrink-0 rounded-xl border border-border object-cover"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-bold text-pearl">{title}</p>
            <p className="mt-0.5 text-xs font-semibold text-gold">
              {isFree ? "FREE · Instant Claim" : priceLabel}
            </p>
            <p className="mt-0.5 truncate font-mono text-[10px] text-mist" dir="ltr">
              ilwirsports.app/product/{slug}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-2 text-center">
          <button
            type="button"
            onClick={shareWhatsapp}
            data-testid="share-channel-whatsapp"
            className="flex min-h-11 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card/60 p-2 text-[10px] font-semibold text-pearl transition hover:border-[#25D366]/60"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-[#25D366] text-black">
              <MessageCircle className="h-5 w-5" />
            </span>
            <span>WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={shareFacebook}
            data-testid="share-channel-facebook"
            className="flex min-h-11 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card/60 p-2 text-[10px] font-semibold text-pearl transition hover:border-blue-400/60"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-[#1877F2] font-display text-base font-black text-white">
              f
            </span>
            <span>Facebook</span>
          </button>

          <button
            type="button"
            onClick={shareTelegram}
            data-testid="share-channel-telegram"
            className="flex min-h-11 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card/60 p-2 text-[10px] font-semibold text-pearl transition hover:border-sky-400/60"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-[#26A5E4] text-white">
              <Send className="h-4 w-4" />
            </span>
            <span>Telegram</span>
          </button>

          <button
            type="button"
            onClick={shareX}
            data-testid="share-channel-x"
            className="flex min-h-11 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card/60 p-2 text-[10px] font-semibold text-pearl transition hover:border-white/40"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-zinc-900 font-display text-sm font-black text-white ring-1 ring-white/20">
              𝕏
            </span>
            <span>X</span>
          </button>

          <button
            type="button"
            onClick={() => void shareNative()}
            data-testid="share-channel-system"
            className="flex min-h-11 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card/60 p-2 text-[10px] font-semibold text-pearl transition hover:border-gold/50"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40">
              <Share2 className="h-4 w-4" />
            </span>
            <span>More</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void copyCaption()}
            data-testid="share-copy-caption"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-4 text-xs font-semibold text-pearl transition hover:border-gold/45"
          >
            {copiedCaption ? <Check className="h-4 w-4 text-emerald-glow" /> : <Copy className="h-4 w-4 text-mist" />}
            <span>{copiedCaption ? "Caption copied" : "Copy caption"}</span>
          </button>
          <button
            type="button"
            onClick={() => void copyLink()}
            data-testid="share-copy-link"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-gold/50 bg-gold/15 px-4 text-xs font-semibold text-gold transition hover:bg-gold/25"
          >
            {copiedLink ? <Check className="h-4 w-4 text-emerald-glow" /> : <Link2 className="h-4 w-4" />}
            <span>{copiedLink ? "Link copied" : "Copy link"}</span>
          </button>
        </div>
      </div>
    </PremiumSheet>
  );
}
