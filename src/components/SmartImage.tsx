import { forwardRef, memo, useRef, useState } from "react";
import {
  imgProps,
  type ImgPropsOptions,
  areSupabaseImageTransformsDisabled,
  disableSupabaseImageTransforms,
} from "@/lib/img";
import { logImageLoad } from "@/lib/perf";
import { isGalleryMediaUrl, useGalleryUrl } from "@/lib/gallery-url";

type Props = Omit<
  React.ImgHTMLAttributes<HTMLImageElement>,
  "src" | "srcSet" | "sizes" | "width" | "height" | "loading"
> & {
  src: string | null | undefined;
  alt: string;
  /** Intrinsic CSS width — drives Supabase render width and srcSet. */
  width?: number;
  height?: number;
  quality?: number;
  /** Optional Supabase resizing mode; default remains unchanged for other images. */
  resizeMode?: ImgPropsOptions["resize"];
  sizes?: string;
  loading?: "lazy" | "eager";
  fetchPriority?: ImgPropsOptions["fetchPriority"];
  /** Surface label used in perf events (e.g. "store-grid"). */
  surface?: string;
};

/**
 * Drop-in <img> replacement that:
 *  - Generates Supabase render URL (returns WebP/AVIF when supported)
 *  - Emits a 1x/2x srcSet so the browser HTTP cache key is stable
 *  - Sets loading="lazy" + decoding="async" by default (browser caches reuse)
 *  - Memoized to prevent parent re-renders from causing src/srcset reset flicker
 *  - Logs decode time via `logImageLoad` (sampled)
 */
const SmartImageInner = forwardRef<HTMLImageElement, Props>(function SmartImageInner(
  {
    src,
    alt,
    width,
    height,
    quality,
    resizeMode,
    sizes,
    loading,
    fetchPriority,
    surface,
    onLoad,
    onError,
    style,
    ...rest
  },
  ref,
) {
  const tRef = useRef<number>(typeof performance !== "undefined" ? performance.now() : 0);
  // If this tenant cannot transform images, the first render-URL failure turns the
  // transforms off globally and this state forces one retry against the object URL.
  const [transformsOff, setTransformsOff] = useState(areSupabaseImageTransformsDisabled());
  // Gallery media is a private bucket — swap legacy public URLs and bare
  // storage paths for a short-lived signed URL on the fly.
  const galleryResolved = useGalleryUrl(isGalleryMediaUrl(src) ? src : null);
  const effectiveSrc = galleryResolved ?? src ?? "";
  const props = imgProps(effectiveSrc, {
    width,
    height,
    quality,
    resize: resizeMode,
    sizes,
    loading,
    fetchPriority,
  });

  // No transforms available: serve the original object, unmodified.
  if (transformsOff) {
    props.src = effectiveSrc;
    delete props.srcSet;
  }

  return (
    <img
      ref={ref}
      alt={alt}
      {...props}
      {...rest}
      // Reserve space with a neutral surface so a slow decode doesn't flash
      // the parent background through. Cheap, no extra DOM.
      style={{ backgroundColor: "var(--surface-muted, rgba(255,255,255,0.04))", ...style }}
      onLoad={(e) => {
        try {
          if (src && tRef.current) {
            const ms = performance.now() - tRef.current;
            const cached = ms < 8;
            const renderedUrl =
              (e.currentTarget as HTMLImageElement).currentSrc || props.src || src;
            logImageLoad({ url: renderedUrl, ms, width, cached, surface });
          }
        } catch {
          // ignore perf failures
        }
        onLoad?.(e);
      }}
      onError={(e) => {
        const el = e.currentTarget as HTMLImageElement;
        const attempted = el.currentSrc || props.src || "";
        if (!transformsOff && attempted.includes("/render/image/")) {
          // The endpoint answered 403 FeatureNotEnabled: stop using it and retry
          // once against the object URL, which is the same bytes at full size.
          disableSupabaseImageTransforms();
          setTransformsOff(true);
          return;
        }
        onError?.(e);
      }}
    />
  );
});

/**
 * Memo guard: SmartImage only needs to re-render when src / dimensions /
 * loading hints change. Parent list re-renders (which are common during
 * scroll, realtime updates, etc.) no longer reset the underlying <img>,
 * which is the main cause of perceived image flicker.
 */
export const SmartImage = memo(SmartImageInner, (prev, next) => {
  return (
    prev.src === next.src &&
    prev.width === next.width &&
    prev.height === next.height &&
    prev.quality === next.quality &&
    prev.resizeMode === next.resizeMode &&
    prev.sizes === next.sizes &&
    prev.loading === next.loading &&
    prev.fetchPriority === next.fetchPriority &&
    prev.alt === next.alt &&
    prev.className === next.className
  );
});
