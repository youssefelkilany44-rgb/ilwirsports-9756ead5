/**
 * ProfileCardExport — share / download a luxury player card.
 *
 * Reuses the existing OG endpoint (/api/public/og/user/$handle) so the
 * shared image matches the public preview exactly — no canvas fragility,
 * no html-to-image dependency. One-tap navigator.share with download
 * fallback for browsers without the Web Share API.
 */
import { useState } from "react";
import { Share2, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { shareUrl } from "@/lib/routes";

type Props = {
  handle: string;
  displayName: string;
};

function ogImageUrl(handle: string) {
  // Same-origin relative URL avoids cross-origin fetch failures in the
  // preview environment (proxy blocks cross-origin fetches) and still
  // resolves to the correct public card in production.
  return `/api/public/og/user/${handle}`;
}

export function ProfileCardExport({ handle, displayName }: Props) {
  const [busy, setBusy] = useState<null | "share" | "download">(null);
  const url = shareUrl.user(handle);
  const imgUrl = ogImageUrl(handle);

  const onShare = async () => {
    setBusy("share");
    try {
      // Try native share with the actual image attached
      if (typeof navigator !== "undefined" && (navigator as any).canShare) {
        try {
          const res = await fetch(imgUrl);
          const blob = await res.blob();
          const file = new File([blob], `${handle}-ilwir.svg`, { type: blob.type || "image/svg+xml" });
          if ((navigator as any).canShare({ files: [file] })) {
            await (navigator as any).share({
              title: `${displayName} — ILWIR`,
              text: "No Ego. Just ILWIR.",
              files: [file],
              url,
            });
            return;
          }
        } catch {
          // fall through to URL share
        }
      }
      if (typeof navigator !== "undefined" && (navigator as any).share) {
        await (navigator as any).share({
          title: `${displayName} — ILWIR`,
          text: "No Ego. Just ILWIR.",
          url,
        });
        return;
      }
      // Final fallback — copy link
      await navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard");
    } catch (e: any) {
      if (e?.name !== "AbortError") {
        toast.error(e?.message ?? "Couldn't share");
      }
    } finally {
      setBusy(null);
    }
  };

  const onDownload = async () => {
    setBusy("download");
    try {
      const res = await fetch(imgUrl);
      const blob = await res.blob();
      const a = document.createElement("a");
      const objectUrl = URL.createObjectURL(blob);
      a.href = objectUrl;
      a.download = `${handle}-ilwir-card.svg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objectUrl);
      toast.success("Card downloaded");
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't download");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={onShare}
        disabled={busy !== null}
        className="flex items-center justify-center gap-1.5 rounded-2xl border border-gold/40 bg-gold/10 px-3 py-2.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-gold transition active:scale-[0.98] disabled:opacity-60"
      >
        {busy === "share" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
        Share Card
      </button>
      <button
        type="button"
        onClick={onDownload}
        disabled={busy !== null}
        className="flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-core/50 bg-emerald-core/10 px-3 py-2.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow transition active:scale-[0.98] disabled:opacity-60"
      >
        {busy === "download" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
        Download
      </button>
    </div>
  );
}
