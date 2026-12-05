// P0 Store convergence — premium PDP media gallery.
//
// Replaces the hero-image + unlabelled thumbnails with a real gallery:
// embla swipe with momentum + deterministic snap (same in-repo pattern as
// DuaSheet), adjacent-image preload, counter, accessible thumbnail buttons,
// keyboard arrows, reduced-motion behaviour, and an immersive viewer with
// pinch/double-tap zoom, pan, swipe-between-only-when-unzoomed, Escape/back
// close, and focus discipline. No dots-only nav.
//
// Media source of truth stays the product payload (url + position). Alt text
// derives from product metadata (title + index); hi-res zoom reuses the same
// source URL (the catalog serves full-resolution files).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import useEmblaCarousel from "embla-carousel-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { isBundledStoreLadderImage } from "@/lib/store-media-ladder";
import { isSupabaseStorageUrl, transformSupabaseImage } from "@/lib/img";

export interface GalleryMedia {
  url: string;
  alt: string;
}

type ViewerSession = { galleryKey: string; opener: HTMLButtonElement };

export interface ProductGalleryProps {
  images: GalleryMedia[];
  title: string;
  /**
   * @deprecated T-014-024 replaced this single-sibling lookup with the generated
   * width ladder (`ladderSrcSet`). The prop is retained so existing callers and
   * tests keep compiling; the gallery no longer reads it. Remove only alongside
   * its call site in `ProductDetail.tsx`.
   */
  webpSiblingOf: (url: string) => string | null;
  videoThumb?: {
    poster: string | null;
    active: boolean;
    playLabel: string;
    onSelect: () => void;
  } | null;
  activeExternalUrl: string | null;
  onSelectImage: (url: string) => void;
  heroEager?: boolean;
  /**
   * Video hero override. When set, the hero frame renders this node (the
   * product video player) INSTEAD of the still carousel — but the gallery
   * shell (thumbnail rail, counter, viewer) stays mounted. Selecting the
   * video must change the active media ONLY; it must never replace or
   * filter the media collection, or the shopper cannot return to stills.
   */
  heroOverride?: ReactNode | null;
  /** Label shown in the counter slot while the override hero is active. */
  heroOverrideLabel?: string | null;
  /** Escape/back while the override hero is active returns to stills. */
  onExitOverride?: () => void;
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

/**
 * T-014-024 — delivery ladder resolution.
 *
 * The generated rungs are predictable siblings: `<name>-<w>.webp` / `.avif`.
 * Sources are 1254x1254, so only 320/480/640/960 exist; 1280/1600/2048 were
 * deliberately NOT generated because they would upscale (never upscale).
 *
 * The full-size `<name>.webp` (1254 wide) is the top rung — it already existed
 * and is what `webpSiblingOf` resolves to, so the widest descriptor stays
 * truthful without inventing resolution.
 *
 * Returns null for any url that is not a ladder-managed PNG, so non-flagship
 * media keeps the plain `<picture>` path unchanged.
 */
const LADDER_WIDTHS = [320, 480, 640, 960] as const;

function ladderSiblingOf(
  url: string | null | undefined,
  width: number,
  fmt: "webp" | "avif",
): string | null {
  if (!isBundledStoreLadderImage(url)) return null;
  return url!.replace(/\.png(\?|#|$)/i, `-${width}.${fmt}$1`);
}

function ladderSrcSet(url: string | null | undefined, fmt: "webp" | "avif"): string | null {
  if (!isBundledStoreLadderImage(url)) return null;
  const parts = LADDER_WIDTHS.map((w) => {
    const s = ladderSiblingOf(url, w, fmt);
    return s ? `${s} ${w}w` : null;
  }).filter(Boolean) as string[];
  // Top rung: only the full-size WebP exists (the ladder script never emits a
  // full-size AVIF), so AVIF tops out at 960w.
  if (fmt === "webp") parts.push(`${url!.replace(/\.png(\?|#|$)/i, ".webp$1")} 1254w`);
  return parts.join(", ");
}

/**
 * Supabase-hosted product art (e.g. a 1600x2000 promo webp, ~500KB) has no
 * pre-built ladder. Serve resized renditions through the storage render
 * endpoint so a 375px phone downloads ~750px, not the full original. The
 * plain `src` stays as the fallback.
 *
 * resize=contain is load-bearing: with ONLY a width param the render
 * endpoint crops to width x ORIGINAL height (verified live: a 1200x1500
 * hero came back 480x1500 - a narrow center strip - which object-contain
 * then letterboxed into dark side bands, and the ratio-measuring onLoad
 * clamped the gallery container to a tall 0.8 box). contain + width keeps
 * the source aspect ratio.
 */
// Top rung 1440: DPR-3 phones (390-430 CSS px) need up to ~1290-1500w for a
// crisp hero; 1080 visibly softened on flagship displays.
const SUPABASE_RENDER_WIDTHS = [480, 750, 1080, 1440] as const;

/**
 * 64px thumbnail rail rung for Supabase-hosted media. Without this the rail
 * shipped the FULL original (a 509KB webp + three ~115KB JPEGs on the duas
 * PDP) for 64px thumbs. 256w covers 64px at up to DPR-4.
 */
export function supabaseThumbSrc(url: string | null | undefined): string | null {
  if (!url || isBundledStoreLadderImage(url) || !isSupabaseStorageUrl(url)) return null;
  return transformSupabaseImage(url, { width: 256, quality: 70, resize: "contain" });
}
export function supabaseHeroSrcSet(url: string | null | undefined): string | null {
  if (!url || isBundledStoreLadderImage(url) || !isSupabaseStorageUrl(url)) return null;
  return SUPABASE_RENDER_WIDTHS.map(
    (w) => `${transformSupabaseImage(url, { width: w, quality: 75, resize: "contain" })} ${w}w`,
  ).join(", ");
}

/** Honest `sizes`: the hero is full-bleed on mobile, half-width from md up. */
const GALLERY_SIZES = "(max-width: 767px) 100vw, 50vw";

export function ProductGallery({
  images,
  title,
  webpSiblingOf,
  videoThumb,
  activeExternalUrl,
  onSelectImage,
  heroEager = true,
  heroOverride = null,
  heroOverrideLabel = null,
  onExitOverride,
}: ProductGalleryProps) {
  const { t } = useI18n();
  const reduced = useMotionPreference();
  const [emblaRef, embla] = useEmblaCarousel(
    useMemo(
      () => ({ loop: images.length > 1, align: "center" as const, skipSnaps: false }),
      [images.length],
    ),
  );
  const [storedIndex, setIndex] = useState(0);
  // The collection may shrink before Embla emits reInit. Never render or announce an out-of-range frame.
  const index = images.length ? clamp(storedIndex, 0, images.length - 1) : 0;
  useEffect(() => { if (storedIndex !== index) setIndex(index); }, [storedIndex, index]);
  // Keep a stable frame across swipes. Use the primary artwork's actual aspect,
  // rather than forcing square/landscape product photos into a portrait box.
  const primaryUrl = images[0]?.url;
  const [measuredPrimary, setMeasuredPrimary] = useState<{ url: string; ratio: number } | null>(
    null,
  );
  const frameRatio =
    measuredPrimary?.url === primaryUrl && measuredPrimary
      ? measuredPrimary.ratio
      : isBundledStoreLadderImage(primaryUrl)
        ? 1
        : 0.8;
  // Session identity is the ordered URL values, not the parent array identity.
  const galleryKey = JSON.stringify([title, images.map((image) => image.url)]);
  const [viewerSession, setViewerSession] = useState<ViewerSession | null>(null);
  const latestViewerSessionRef = useRef<ViewerSession | null>(null);
  const viewerOpen =
    viewerSession !== null &&
    viewerSession.galleryKey === galleryKey &&
    images.length > 0 &&
    !heroOverride;
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const heroWrapRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const openViewerBtnRef = useRef<HTMLButtonElement>(null);
  const emptyHeroRef = useRef<HTMLDivElement>(null);
  const viewerDialogRef = useRef<HTMLDivElement>(null);
  const pinchRef = useRef({ dist: 0, zoom: 1 });
  const panRef = useRef({ x: 0, y: 0, sx: 0, sy: 0, active: false });

  // The parent owns the canonical selected image (variant/media relationship).
  // Resolve it to an index.
  //
  // T-014-023: a package with NO distinct media resolves to `null` (or to a url
  // outside the set). Both mean "keep the current frame". The previous
  // `return 0` fallback was a silent reset-to-first-image, which is the exact
  // 013 T122 negative control.
  const matchedIndex = useMemo(() => {
    if (images.length === 0 || !activeExternalUrl) return null;
    const i = images.findIndex((m) => m.url === activeExternalUrl);
    return i >= 0 ? i : null;
  }, [images, activeExternalUrl]);

  useEffect(() => {
    if (matchedIndex !== null) setIndex(matchedIndex);
  }, [matchedIndex]);

  useEffect(() => {
    if (!embla || matchedIndex === null) return;
    embla.scrollTo(matchedIndex, true);
  }, [embla, matchedIndex]);

  useEffect(() => {
    if (!embla) return;
    const onSelect = () => {
      const i = embla.selectedScrollSnap();
      setIndex(i);
      const m = images[i];
      if (m && m.url !== activeExternalUrl) onSelectImage(m.url);
    };
    embla.on("select", onSelect);
    embla.on("reInit", onSelect);
    return () => {
      embla.off("select", onSelect);
      embla.off("reInit", onSelect);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embla, images]);

  const goTo = useCallback(
    (i: number) => {
      const clamped = clamp(i, 0, images.length - 1);
      if (embla) {
        embla.scrollTo(clamped, reduced ? true : false);
      } else {
        setIndex(clamped);
        const m = images[clamped];
        if (m) onSelectImage(m.url);
      }
    },
    [embla, images, onSelectImage, reduced],
  );

  // Preload previous/next assets so swipes never show a blank frame.
  useEffect(() => {
    if (images.length < 2 || typeof Image === "undefined") return;
    for (const d of [-1, 1]) {
      const m = images[(index + d + images.length) % images.length];
      if (m) {
        const im = new Image();
        im.decoding = "async";
        im.src = m.url;
      }
    }
  }, [images, index]);

  // A replacement collection or video hero ends this viewer session. An old
  // session must not reopen if the previous collection is rendered again.
  useEffect(() => {
    if (viewerSession && !viewerOpen) setViewerSession(null);
  }, [viewerSession, viewerOpen]);

  // Scroll ownership lasts for the session, not each image/zoom update.
  useEffect(() => {
    if (!viewerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // History back closes the viewer before leaving the PDP.
    const onPop = () => setViewerSession(null);
    window.addEventListener("popstate", onPop);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("popstate", onPop);
    };
  }, [viewerOpen]);

  // Keep the existing media keys without re-running autofocus on navigation.
  // The modal primitive owns Tab containment, including changing controls.
  useEffect(() => {
    if (!viewerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !viewerDialogRef.current?.contains(document.activeElement)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        setViewerSession(null);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (zoom <= 1) goTo(index + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (zoom <= 1) goTo(index - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewerOpen, goTo, index, zoom]);

  // Override hero (product video): Escape returns to stills. The viewer owns
  // Escape while open, so this listener yields to it.
  useEffect(() => {
    if (!heroOverride || viewerOpen || !onExitOverride) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onExitOverride();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [heroOverride, viewerOpen, onExitOverride]);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    panRef.current = { x: 0, y: 0, sx: 0, sy: 0, active: false };
  }, []);

  const openViewer = useCallback(
    (i: number, opener: HTMLButtonElement) => {
      const session = { galleryKey, opener };
      latestViewerSessionRef.current = session;
      setIndex(i);
      resetZoom();
      setViewerSession(session);
    },
    [galleryKey, resetZoom],
  );

  // Move focus before React removes the focused navigation control. This is
  // shared by pointer zoom and pinch; the post-commit fallback below remains
  // for browser focus races and Radix effect replay.
  const focusBeforeZoom = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && viewerDialogRef.current?.contains(active) && active.hasAttribute("data-viewer-navigation")) {
      closeBtnRef.current?.focus({ preventScroll: true });
    }
  }, []);

  const toggleZoom = useCallback(
    (e: React.MouseEvent) => {
      if (zoom > 1) {
        resetZoom();
        return;
      }
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      // Failed or not-yet-measured images have no geometry to pan against.
      const x = rect.width > 0 ? ((e.clientX - rect.left) / rect.width - 0.5) * -100 : 0;
      const y = rect.height > 0 ? ((e.clientY - rect.top) / rect.height - 0.5) * -100 : 0;
      focusBeforeZoom();
      setPan({ x, y });
      setZoom(2.5);
    },
    [zoom, resetZoom, focusBeforeZoom],
  );

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      const t = e.touches;
      if (t.length === 2) {
        const d = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
        pinchRef.current = { dist: d, zoom };
      } else if (t.length === 1 && zoom > 1) {
        panRef.current = {
          x: pan.x,
          y: pan.y,
          sx: t[0].clientX,
          sy: t[0].clientY,
          active: true,
        };
      }
    },
    [zoom, pan],
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      const t = e.touches;
      if (t.length === 2 && pinchRef.current.dist > 0) {
        const d = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
        const next = clamp((pinchRef.current.zoom * d) / pinchRef.current.dist, 1, 4);
        if (next > 1) focusBeforeZoom();
        setZoom(next);
        if (next <= 1) setPan({ x: 0, y: 0 });
        return;
      }
      if (t.length === 1 && panRef.current.active && zoom > 1) {
        const dx = ((t[0].clientX - panRef.current.sx) / 200) * 100;
        const dy = ((t[0].clientY - panRef.current.sy) / 200) * 100;
        const nx = clamp(panRef.current.x + dx, -80, 80);
        const ny = clamp(panRef.current.y + dy, -80, 80);
        setPan({ x: nx, y: ny });
      }
    },
    [zoom, focusBeforeZoom],
  );

  const onTouchEnd = useCallback(() => {
    pinchRef.current.dist = 0;
    panRef.current.active = false;
  }, []);

  // Radix is the single owner of Tab containment. Keep real buttons in the
  // default tab order explicitly: no competing capture-phase focus trap.
  // The zoom transition still moves a disappearing navigation focus to Close.
  useEffect(() => {
    if (!viewerOpen || zoom <= 1) return;
    const dialog = viewerDialogRef.current;
    const active = document.activeElement;
    if (dialog && (active === dialog || !dialog.contains(active))) closeBtnRef.current?.focus({ preventScroll: true });
  }, [viewerOpen, zoom]);

  const onHeroKey = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goTo(index + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goTo(index - 1);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openViewer(index, e.currentTarget);
      }
    },
    [goTo, index, openViewer],
  );

  const current = images[index] ?? images[0] ?? null;
  const showArrows = images.length > 1;
  // T-014-022: clamp, do not go inert. `index === 0 && images.length <= 1` was
  // unreachable whenever the arrows render (showArrows requires length > 1), so
  // neither arrow ever disabled — a silently inert control.
  const atStart = index <= 0;
  const atEnd = index >= images.length - 1;
  const labelled = (i: number) =>
    t("store.product.galleryImageLabel", { title, current: i + 1, total: images.length });

  // T-014-021: a rail that clips must signpost the overflow. Five items on a
  // 320px viewport is exactly the clipping range, and Baymard's finding is that
  // truncating thumbnails without an indicator makes users miss visuals.
  const thumbsRef = useRef<HTMLDivElement>(null);
  const [thumbsOverflow, setThumbsOverflow] = useState(false);
  const measureThumbs = useCallback(() => {
    const el = thumbsRef.current;
    if (!el) return;
    setThumbsOverflow(el.scrollWidth - el.clientWidth > 2);
  }, []);
  useEffect(() => {
    measureThumbs();
    const el = thumbsRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureThumbs);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measureThumbs, images.length, videoThumb]);

  return (
    <div data-testid="pdp-gallery">
      {/* Hero: override (video) or still carousel. The collection behind the
          hero never changes with the selection — only the active frame does. */}
      <div
        ref={heroWrapRef}
        className="w-full overflow-hidden rounded-3xl bg-onyx ring-1 ring-border"
        style={{ aspectRatio: frameRatio }}
        data-testid={heroOverride ? "pdp-gallery-hero-video" : "pdp-gallery-hero-stills"}
      >
        {heroOverride ? (
          heroOverride
        ) : images.length === 0 ? (
          <div
            ref={emptyHeroRef}
            tabIndex={-1}
            className="grid h-full place-items-center focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400"
            role="img"
            aria-label={title}
          >
            <span className="text-mist" aria-hidden="true">
              ◆
            </span>
          </div>
        ) : (
          <div className="embla h-full" ref={emblaRef}>
            <div className="flex h-full touch-pan-y">
              {images.map((m, i) => (
                <div
                  key={`${m.url}-${i}`}
                  className="relative h-full min-w-0 flex-[0_0_100%]"
                  aria-hidden={i !== index}
                >
                  <button
                    type="button"
                    onClick={(event) => openViewer(i, event.currentTarget)}
                    onKeyDown={onHeroKey}
                    aria-label={labelled(i)}
                    aria-current={i === index}
                    tabIndex={i === index ? 0 : -1}
                    className="block h-full w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    <picture className="pointer-events-none block h-full w-full">
                      {/* T-014-024: AVIF → WebP → PNG. Each source carries the
                          truthful width ladder; a browser that supports none
                          falls back to the PNG `src` below. */}
                      {ladderSrcSet(m.url, "avif") && (
                        <source
                          srcSet={ladderSrcSet(m.url, "avif")!}
                          sizes={GALLERY_SIZES}
                          type="image/avif"
                        />
                      )}
                      {ladderSrcSet(m.url, "webp") && (
                        <source
                          srcSet={ladderSrcSet(m.url, "webp")!}
                          sizes={GALLERY_SIZES}
                          type="image/webp"
                        />
                      )}
                      <img
                        src={m.url}
                        srcSet={supabaseHeroSrcSet(m.url) ?? undefined}
                        sizes={supabaseHeroSrcSet(m.url) ? GALLERY_SIZES : undefined}
                        alt={m.alt}
                        loading={heroEager && i === 0 ? "eager" : "lazy"}
                        fetchPriority={heroEager && i === 0 ? "high" : "auto"}
                        decoding="async"
                        draggable={false}
                        onLoad={(e) => {
                          if (i !== 0 || !primaryUrl) return;
                          const img = e.currentTarget;
                          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                            const ratio = clamp(img.naturalWidth / img.naturalHeight, 0.8, 1.5);
                            setMeasuredPrimary((previous) =>
                              previous?.url === primaryUrl && previous.ratio === ratio
                                ? previous
                                : { url: primaryUrl, ratio },
                            );
                          }
                        }}
                        className="h-full w-full object-contain"
                      />
                    </picture>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Counter + arrows + zoom affordance. In override mode the slot names
          the active media instead of counting stills. */}
      {(images.length > 0 || heroOverride) && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <p
            className="text-xs tabular-nums text-mist"
            role="status"
            aria-live="polite"
            data-testid="pdp-gallery-counter"
          >
            {heroOverride
              ? (heroOverrideLabel ?? videoThumb?.playLabel ?? title)
              : t("store.product.galleryCounter", { current: index + 1, total: images.length })}
          </p>
          <div className="flex items-center gap-1">
            {/* No still-viewer affordance while the video heroes: opening a
                still viewer over a playing video strands its audio behind an
                overlay. Stills are one thumb tap away. */}
            {!heroOverride && (
              <button
                ref={openViewerBtnRef}
                type="button"
                onClick={(event) => openViewer(index, event.currentTarget)}
                aria-label={t("store.product.openViewer")}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-mist ring-1 ring-border transition hover:text-pearl hover:ring-gold/40 focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            {showArrows && (
              <>
                <button
                  type="button"
                  onClick={() => goTo(index - 1)}
                  disabled={atStart}
                  aria-label={t("store.product.prevImage")}
                  className="hidden h-11 w-11 items-center justify-center rounded-full text-mist ring-1 ring-border transition hover:text-pearl hover:ring-gold/40 focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-40 md:inline-flex"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => goTo(index + 1)}
                  disabled={atEnd}
                  aria-label={t("store.product.nextImage")}
                  className="hidden h-11 w-11 items-center justify-center rounded-full text-mist ring-1 ring-border transition hover:text-pearl hover:ring-gold/40 focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-40 md:inline-flex"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Thumbnail rail: real buttons with selected state exposed to SR. */}
      {(videoThumb || images.length > 1) && (
        <div
          ref={thumbsRef}
          onScroll={measureThumbs}
          // Axe scrollable-region-focusable: a scrollable rail must be
          // keyboard-focusable so keyboard users can scroll it with arrows.
          // Focus token matches the gallery's existing amber-400 ring.
          tabIndex={0}
          className="mt-3 flex gap-2 overflow-x-auto rounded-lg pb-1 [scrollbar-width:thin] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          role="group"
          aria-label={t("store.product.thumbnailsLabel")}
          data-testid="pdp-gallery-thumbs"
        >
          {videoThumb && (
            <button
              key="video-thumb"
              type="button"
              onClick={videoThumb.onSelect}
              aria-label={videoThumb.playLabel}
              aria-pressed={videoThumb.active}
              className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg ring-2 transition focus-visible:ring-amber-400 ${
                videoThumb.active ? "ring-amber-400" : "ring-border hover:ring-amber-400/40"
              }`}
            >
              {videoThumb.poster ? (
                <img
                  src={videoThumb.poster}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="h-full w-full bg-gradient-to-br from-graphite to-card" />
              )}
              <span className="absolute inset-0 grid place-items-center bg-black/40">
                <span className="rounded-full bg-black/60 p-1.5 ring-1 ring-white/20">
                  <svg viewBox="0 0 24 24" className="h-3 w-3 fill-pearl" aria-hidden="true">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              </span>
            </button>
          )}
          {images.map((m, i) => {
            const active = i === index;
            return (
              <button
                key={`${m.url}-${i}`}
                type="button"
                onClick={() => goTo(i)}
                aria-label={labelled(i)}
                aria-pressed={active}
                aria-current={active}
                data-testid={active ? "pdp-thumb-active" : undefined}
                className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg ring-2 transition focus-visible:ring-amber-400 ${
                  active ? "ring-amber-400" : "ring-border hover:ring-amber-400/40"
                }`}
              >
                <picture className="block h-full w-full">
                  {/* Thumbnails render at 64px — the 320w rung is already
                      generous, so pin it rather than shipping a 1254px file. */}
                  {ladderSiblingOf(m.url, 320, "avif") && (
                    <source srcSet={ladderSiblingOf(m.url, 320, "avif")!} type="image/avif" />
                  )}
                  {ladderSiblingOf(m.url, 320, "webp") && (
                    <source srcSet={ladderSiblingOf(m.url, 320, "webp")!} type="image/webp" />
                  )}
                  <img
                    src={supabaseThumbSrc(m.url) ?? m.url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                </picture>
              </button>
            );
          })}
        </div>
      )}
      {thumbsOverflow && (videoThumb || images.length > 1) && (
        <p
          data-testid="pdp-thumb-overflow"
          className="mt-1 text-[11px] tabular-nums text-mist"
          aria-hidden="true"
        >
          {t("store.product.moreThumbs", {
            count: (videoThumb ? images.length + 1 : images.length) - (videoThumb ? 5 : 4),
          })}
        </p>
      )}

      {/* Immersive viewer. */}
      {viewerOpen && current && viewerSession && (
        <DialogPrimitive.Root
          open
          onOpenChange={(open) => {
            if (!open) setViewerSession(null);
          }}
        >
          <DialogPrimitive.Portal>
            <DialogPrimitive.Content
              ref={viewerDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={labelled(index)}
              data-testid="pdp-viewer"
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                closeBtnRef.current?.focus({ preventScroll: true });
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                // Radix restores after unmount. Do not let an old session steal
                // focus from a newly opened viewer, including effect replay.
                if (
                  latestViewerSessionRef.current !== viewerSession ||
                  viewerDialogRef.current?.isConnected
                )
                  return;
                const candidates = [
                  viewerSession.opener,
                  openViewerBtnRef.current,
                  heroWrapRef.current?.querySelector<HTMLButtonElement>(
                    'button[aria-current="true"]',
                  ),
                  thumbsRef.current?.querySelector<HTMLButtonElement>(
                    'button[aria-pressed="true"]',
                  ),
                  emptyHeroRef.current,
                ];
                for (const target of candidates) {
                  if (
                    !target?.isConnected ||
                    (target instanceof HTMLButtonElement && target.disabled) ||
                    target.closest('[hidden], [inert], [aria-hidden="true"]')
                  )
                    continue;
                  target.focus({ preventScroll: true });
                  if (document.activeElement === target) break;
                }
              }}
              className="fixed inset-0 z-[100] flex flex-col bg-black/95"
              style={{
                paddingTop: "env(safe-area-inset-top, 0px)",
                paddingBottom: "env(safe-area-inset-bottom, 0px)",
              }}
            >
              <DialogPrimitive.Title className="sr-only">{labelled(index)}</DialogPrimitive.Title>
              <div className="flex items-center justify-between px-4 py-3">
                <p className="text-xs tabular-nums text-pearl/80" role="status" aria-live="polite">
                  {t("store.product.galleryCounter", { current: index + 1, total: images.length })}
                </p>
                <button
                  ref={closeBtnRef}
                  type="button"
                  tabIndex={0}
                  onClick={() => setViewerSession(null)}
                  aria-label={t("store.product.closeViewer")}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-pearl ring-1 ring-white/20 transition hover:ring-gold/50 focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div
                className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
                onTouchStart={onTouchStart}
                onTouchMove={onTouchMove}
                onTouchEnd={onTouchEnd}
              >
                <img
                  key={current.url}
                  src={current.url}
                  alt={current.alt}
                  draggable={false}
                  onClick={toggleZoom}
                  onDoubleClick={toggleZoom}
                  className="max-h-full max-w-full object-contain transition-transform duration-150 motion-reduce:transition-none"
                  style={{
                    transform: `translate(${pan.x}%, ${pan.y}%) scale(${zoom})`,
                    touchAction: zoom > 1 ? "none" : "pan-y",
                    cursor: zoom > 1 ? "grab" : "zoom-in",
                  }}
                />
                {zoom <= 1 && images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        resetZoom();
                        goTo(index - 1);
                      }}
                      tabIndex={0}
                      data-viewer-navigation=""
                      aria-label={t("store.product.prevImage")}
                      className="absolute left-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-pearl ring-1 ring-white/20 focus-visible:ring-2 focus-visible:ring-amber-400"
                    >
                      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetZoom();
                        goTo(index + 1);
                      }}
                      tabIndex={0}
                      data-viewer-navigation=""
                      aria-label={t("store.product.nextImage")}
                      className="absolute right-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-pearl ring-1 ring-white/20 focus-visible:ring-2 focus-visible:ring-amber-400"
                    >
                      <ChevronRight className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
              <DialogPrimitive.Description className="px-4 pb-4 pt-2 text-center text-[11px] text-pearl/60">
                {t("store.product.viewerHint")}
              </DialogPrimitive.Description>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      )}
    </div>
  );
}
