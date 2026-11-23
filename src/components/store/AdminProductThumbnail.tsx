import { ImageOff, Play } from "lucide-react";
import { resolveAdminProductMedia, type AdminMediaProduct } from "@/lib/store/admin-product-media";

/** Photo or static video poster; never load/play every product video in the index. */
export function AdminProductThumbnail({ product }: { product: AdminMediaProduct }) {
  const media = resolveAdminProductMedia(product);
  return (
    <span
      aria-hidden="true"
      className="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-gradient-to-br from-emerald-950/30 to-background sm:h-[72px] sm:w-[72px]"
    >
      {media.thumbnailUrl ? (
        <img
          src={media.thumbnailUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : (
        <ImageOff className="h-5 w-5 text-muted-foreground" />
      )}
      {media.hasVideo && (
        <span className="absolute bottom-0.5 right-0.5 flex items-center gap-0.5 rounded bg-background/90 px-1 py-0.5 text-[9px] font-bold text-foreground">
          <Play className="h-2.5 w-2.5 fill-current" /> Video
        </span>
      )}
    </span>
  );
}
