import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX, Pause, Play } from "lucide-react";

/**
 * Product showcase video. Blends into the media gallery frame:
 *  - autoplay MUTED + loop + playsinline (validated Safari/iOS combo)
 *  - IntersectionObserver lazy-play: preload="metadata", plays only when
 *    ≥25% visible, pauses when scrolled away (protects load performance)
 *  - Preserves TRUE aspect ratio via object-contain inside a reserved
 *    frame (`aspect-square`) — no layout shift on load, fits 375px cleanly
 *  - Poster shown while metadata loads, subtle mute/unmute + play/pause
 *
 * No autoplay markup shown when there's no video_url — the caller decides
 * whether to render this at all, so the gallery degrades to today's UI.
 */
export function ProductVideo({
  src,
  poster,
  title,
}: {
  src: string;
  poster?: string | null;
  title?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [errored, setErrored] = useState(false);

  useEffect(() => setMounted(true), []);
  useEffect(() => setErrored(false), [src]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || errored || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio >= 0.25) {
            // Muted autoplay is permitted on all major browsers when playsinline is set.
            el.play().catch(() => {
              /* autoplay blocked — user tap will resume via the play button */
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
  }, [src, errored]);

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-3xl bg-gradient-to-br from-graphite to-card ring-1 ring-border">
      {/* aspect-square reserves space → zero CLS. object-contain keeps
          the video's TRUE aspect ratio; nothing crops or distorts it.
          On metadata/network failure we keep the poster visible so the
          hero frame never collapses on mobile or desktop. */}
      {errored ? (
        poster ? (
          <img
            src={poster}
            alt={title ? `${title} — product image` : "Product image"}
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-xs text-mist">
            Video unavailable
          </div>
        )
      ) : (
        <>
          {/* Poster underlay keeps the frame filled during rapid tab-switch
              on mobile (video element remounts and briefly has no first
              frame) — video overlays it as soon as metadata loads. */}
          {poster && (
            <img
              src={poster}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-contain"
            />
          )}
          <video
            // Force a clean remount when the source changes so a stale
            // last-frame from the previous video never lingers on mobile.
            key={src}
            ref={videoRef}
            src={src}
            poster={poster ?? undefined}
            muted={muted}
            loop
            playsInline
            preload="metadata"
            aria-label={title ? `${title} — product video` : "Product video"}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setErrored(true)}
            className="relative h-full w-full object-contain"
          />
        </>
      )}
      {mounted && !errored && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent p-3">
          <button
            type="button"
            onClick={() => {
              const el = videoRef.current;
              if (!el) return;
              if (el.paused) void el.play().catch(() => undefined);
              else el.pause();
            }}
            aria-label={playing ? "Pause video" : "Play video"}
            className="pointer-events-auto rounded-full bg-black/50 p-2 text-pearl backdrop-blur-sm ring-1 ring-white/10 hover:bg-black/70"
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
            }}
            aria-label={muted ? "Unmute video" : "Mute video"}
            className="pointer-events-auto rounded-full bg-black/50 p-2 text-pearl backdrop-blur-sm ring-1 ring-white/10 hover:bg-black/70"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      )}
    </div>
  );
}
