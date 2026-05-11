import { forwardRef, useRef } from "react";
import { imgProps, type ImgPropsOptions } from "@/lib/img";
import { logImageLoad } from "@/lib/perf";

type Props = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet" | "sizes" | "width" | "height" | "loading"> & {
  src: string | null | undefined;
  alt: string;
  /** Intrinsic CSS width — drives Supabase render width and srcSet. */
  width?: number;
  height?: number;
  quality?: number;
  sizes?: string;
  loading?: "lazy" | "eager";
  fetchPriority?: ImgPropsOptions["fetchPriority"];
  /** Surface label used in perf events (e.g. "store-grid"). */
  surface?: string;
};

/**
 * Drop-in <img> replacement that:
 *  - Generates Supabase render URL (returns WebP/AVIF when supported)
 *  - Emits a 1x/2x srcSet
 *  - Sets loading="lazy" + decoding="async" by default
 *  - Logs decode time via `logImageLoad` (sampled)
 */
export const SmartImage = forwardRef<HTMLImageElement, Props>(function SmartImage(
  { src, alt, width, height, quality, sizes, loading, fetchPriority, surface, onLoad, ...rest },
  ref,
) {
  const tRef = useRef<number>(typeof performance !== "undefined" ? performance.now() : 0);
  const props = imgProps(src ?? "", {
    width,
    height,
    quality,
    sizes,
    loading,
    fetchPriority,
  });

  return (
    <img
      ref={ref}
      alt={alt}
      {...props}
      {...rest}
      onLoad={(e) => {
        try {
          if (src && tRef.current) {
            const ms = performance.now() - tRef.current;
            // `complete` + duration ~0 means it was already decoded from cache.
            const cached = ms < 8;
            // Pass the actual rendered URL (post Supabase transform) so the
            // PerformanceResourceTiming lookup matches what the network saw.
            const renderedUrl = (e.currentTarget as HTMLImageElement).currentSrc || props.src || src;
            logImageLoad({ url: renderedUrl, ms, width, cached, surface });
          }
        } catch {
          // ignore perf failures
        }
        onLoad?.(e);
      }}
    />
  );
});
