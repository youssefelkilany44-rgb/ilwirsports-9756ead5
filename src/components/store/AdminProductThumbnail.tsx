import { useState } from "react";
import { ImageOff, Play } from "lucide-react";
import { resolveAdminProductMedia, type AdminMediaProduct } from "@/lib/store/admin-product-media";

/** Photo or static video poster; never load/play every product video in the index. */
export function AdminProductThumbnail({ product }: { product: AdminMediaProduct }) {
  const media = resolveAdminProductMedia(product);
  // A failed CDN URL must not leave a broken-image glyph in compact cards.
  // Remember which URL failed so a later valid product image can render.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(media.thumbnailUrl && failedUrl !== media.thumbnailUrl);
  return (
    <span
      aria-hidden="true"
      className="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-gradient-to-br from-emerald-950/30 to-background sm:h-[72px] sm:w-[72px]"
    >
      {showImage ? (
        <img
          src={media.thumbnailUrl!}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(media.thumbnailUrl)}
          className="h-full w-full object-cover"
        />
      ) : (
        <ImageOff className="h-5 w-5 text-muted-foreground" />
      )}
      {media.hasVideo && (
        <span className="absolute bottom-0.5 end-0.5 flex items-center gap-0.5 rounded bg-background/90 px-1 py-0.5 text-[9px] font-bold text-foreground">
          <Play className="h-2.5 w-2.5 fill-current" /> Video
        </span>
      )}
    </span>
  );
}
