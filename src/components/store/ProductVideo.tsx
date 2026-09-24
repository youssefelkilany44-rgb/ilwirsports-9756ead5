import { useEffect, useMemo, useRef, useState } from "react";
import { Volume2, VolumeX, Pause, Play } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const MUTE_STORAGE_KEY = "ilwir.pdp.video.muted";

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

/**
 * Product showcase video — cinematic, blends into obsidian UI (no black bars).
 *
 * Frame sizing:
 *  - Uses the video's NATURAL aspect ratio (from `aspectRatio` prop OR
 *    read from metadata on first play) so the frame reserves exactly the
 *    space the video needs → zero layout shift, no letterbox rectangles.
 *  - A blurred, scaled copy of the poster fills any residual space behind
 *    an object-contain video (Instagram/Apple pattern), so gaps read as a
 *    seamless cinematic blend instead of hard black edges at any size.
 *
 * Playback:
 *  - Autoplay muted + loop + playsinline (Safari/iOS-safe combo).
 *  - IntersectionObserver: preload="metadata"; plays only ≥25% in view.
 *  - prefers-reduced-motion: never autoplays; shows poster + play button.
 *
 * Sound:
 *  - Default muted (browser requirement). Prominent unmute/mute toggle.
 *  - Choice persists for the browser session (sessionStorage).
 */
export function ProductVideo({
  src,
  poster,
  title,
  aspectRatio,
  variant = "hero",
}: {
  src: string;
  poster?: string | null;
  title?: string;
  /** Natural video aspect ratio (width / height). Falls back to metadata. */
  aspectRatio?: number | null;
  /** "hero" shows full chrome; "cover" is compact (card cover, autoplay only). */
  variant?: "hero" | "cover";
}) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [errored, setErrored] = useState(false);
  const [detectedAspect, setDetectedAspect] = useState<number | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => setMounted(true), []);
  useEffect(() => setErrored(false), [src]);

  // Dev-only autoplay diagnostic — one line per mount, per src.
  useEffect(() => {
    if (!import.meta.env.DEV || typeof window === "undefined") return;

    console.info("[ProductVideo]", {
      variant,
      io: typeof IntersectionObserver !== "undefined",
      reducedMotion,
      src,
    });
  }, [src, variant, reducedMotion]);

  // Restore session mute preference (hero only — cards are always muted).
  useEffect(() => {
    if (variant !== "hero" || typeof window === "undefined") return;
    try {
      const stored = window.sessionStorage.getItem(MUTE_STORAGE_KEY);
      if (stored === "0") setMuted(false);
    } catch {
      /* private mode / disabled storage — silently keep muted default */
    }
  }, [variant]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || errored) return;
    if (reducedMotion) {
      el.pause();
      return;
    }
    // Fallback: browsers without IntersectionObserver (older Safari, some
    // in-app webviews) — just autoplay unconditionally so the cover never
    // sits as a static poster. Muted + loop + playsinline keeps it safe.
    if (typeof IntersectionObserver === "undefined") {
      el.play().catch(() => {
        /* autoplay blocked — user tap resumes */
      });
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio >= 0.25) {
            el.play().catch(() => {
              /* autoplay blocked — user tap resumes */
            });
          } else {
            el.pause();
          }
        }
      },
      { threshold: [0, 0.25, 0.5] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [src, errored, reducedMotion]);

  const effectiveAspect =
    typeof aspectRatio === "number" && aspectRatio > 0 ? aspectRatio : (detectedAspect ?? null);

  const frameStyle = useMemo(
    () =>
      effectiveAspect
        ? ({ aspectRatio: String(effectiveAspect) } as React.CSSProperties)
        : ({ aspectRatio: "1 / 1" } as React.CSSProperties),
    [effectiveAspect],
  );

  const showControls = variant === "hero" && mounted && !errored;

  return (
    <div
      className="relative w-full overflow-hidden rounded-3xl bg-onyx ring-1 ring-border"
      style={frameStyle}
    >
      {/* Cinematic blurred-fill backdrop (poster) — kills black bars, blends
          into the obsidian UI. Sits behind the object-contain video.
          If the video's aspect matches the frame perfectly this is invisible. */}
      {poster && !errored && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 scale-110"
          style={{
            backgroundImage: `url(${poster})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            filter: "blur(28px) saturate(1.15)",
            opacity: 0.6,
          }}
        />
      )}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-onyx/30" />

      {errored ? (
        poster ? (
          <img
            src={poster}
            alt={title ? t("store.product.imageAlt", { title }) : t("store.product.image")}
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center text-xs text-mist">
            {t("store.product.videoUnavailable")}
          </div>
        )
      ) : (
        <>
          {/* Poster underlay to keep the frame filled during rapid tab-switch */}
          {poster && (
            <img
              src={poster}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-contain"
            />
          )}
          <video
            key={src}
            ref={videoRef}
            src={src}
            poster={poster ?? undefined}
            muted={muted}
            loop
            playsInline
            preload="metadata"
            autoPlay={!reducedMotion}
            aria-label={title ? t("store.product.videoAria", { title }) : t("store.product.video")}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setErrored(true)}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight) {
                setDetectedAspect(v.videoWidth / v.videoHeight);
              }
            }}
            className="relative h-full w-full object-contain"
          />
        </>
      )}
      {showControls && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent p-3">
          <button
            type="button"
            onClick={() => {
              const el = videoRef.current;
              if (!el) return;
              if (el.paused) void el.play().catch(() => undefined);
              else el.pause();
            }}
            aria-label={playing ? t("store.product.pauseVideo") : t("store.product.playVideo")}
            className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full bg-black/50 text-pearl backdrop-blur-sm ring-1 ring-white/10 hover:bg-black/70"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              const el = videoRef.current;
              if (!el) return;
              const next = !muted;
              setMuted(next);
              el.muted = next;
              try {
                window.sessionStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
              } catch {
                /* ignore storage failures */
              }
            }}
            aria-label={muted ? t("store.product.unmuteVideo") : t("store.product.muteVideo")}
            className="pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-[11px] font-medium text-pearl backdrop-blur-sm ring-1 ring-white/20 hover:bg-black/80"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span className="hidden sm:inline">{muted ? t("store.product.tapToUnmute") : t("store.product.mute")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
