import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X, ZoomIn, ZoomOut, Loader2, AlertTriangle, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Premium square avatar cropper. Square output @ 512×512, JPEG/WebP.
 *
 * Friendly extras:
 *  - Before / After toggle
 *  - Live preview cards at every real render size (feed, profile, onboarding, card)
 *  - Friendly upload validation (type / size / dimensions)
 *  - Accessible controls (aria-labels, focus ring, keyboard nudging)
 */

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const MIN_DIM = 256;
const RECOMMENDED_DIM = 512;

type Validation = {
  level: "ok" | "warn" | "error";
  message: string;
  detail?: string;
};

function validateUpload(file: File | null, imgSize: { w: number; h: number } | null): Validation {
  if (!file) return { level: "ok", message: "" };
  const type = file.type.toLowerCase();
  if (!ACCEPTED_TYPES.includes(type) && !type.startsWith("image/")) {
    return {
      level: "error",
      message: "This file type isn't supported.",
      detail: "Please upload a JPG, PNG or WEBP image.",
    };
  }
  if (file.size > MAX_BYTES) {
    return {
      level: "error",
      message: `Image is too large (${(file.size / 1024 / 1024).toFixed(1)} MB).`,
      detail: `Maximum 10 MB. Try compressing or picking a smaller photo.`,
    };
  }
  if (imgSize) {
    const smallest = Math.min(imgSize.w, imgSize.h);
    if (smallest < MIN_DIM) {
      return {
        level: "warn",
        message: `Low resolution (${imgSize.w}×${imgSize.h}).`,
        detail: `For crisp avatars, use ${RECOMMENDED_DIM}×${RECOMMENDED_DIM} or larger.`,
      };
    }
  }
  return { level: "ok", message: "Looks great — ready to crop." };
}

export function AvatarCropModal({
  file,
  ringFrom,
  ringTo,
  onCancel,
  onConfirm,
}: {
  file: File | null;
  ringFrom: string;
  ringTo: string;
  onCancel: () => void;
  onConfirm: (blob: Blob, previewDataUrl: string) => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [frameMode, setFrameMode] = useState<"fit" | "fill">("fit");
  const [busy, setBusy] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const draggingRef = useRef<{
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
  } | null>(null);
  const VIEWPORT = 280;

  useEffect(() => {
    if (!file) {
      setSrc(null);
      setImgSize(null);
      setShowOriginal(false);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setSrc(reader.result as string);
    reader.readAsDataURL(file);
  }, [file]);

  useEffect(() => {
    if (!imgSize) return;
    const fit = Math.min(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h);
    setZoom(fit);
    setFrameMode("fit");
    setPos({ x: 0, y: 0 });
  }, [imgSize]);

  const clamp = useCallback(
    (next: { x: number; y: number }, z: number) => {
      if (!imgSize) return next;
      const dispW = imgSize.w * z;
      const dispH = imgSize.h * z;
      const maxX = Math.max(0, (dispW - VIEWPORT) / 2);
      const maxY = Math.max(0, (dispH - VIEWPORT) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, next.x)),
        y: Math.min(maxY, Math.max(-maxY, next.y)),
      };
    },
    [imgSize],
  );

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    draggingRef.current = { startX: e.clientX, startY: e.clientY, baseX: pos.x, baseY: pos.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = draggingRef.current;
    if (!d) return;
    setPos(
      clamp({ x: d.baseX + (e.clientX - d.startX), y: d.baseY + (e.clientY - d.startY) }, zoom),
    );
  };
  const onPointerUp = () => {
    draggingRef.current = null;
  };

  const setZoomClamped = useCallback(
    (z: number) => {
      if (!imgSize) return;
      const fit = Math.min(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h);
      const cover = Math.max(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h);
      const next = Math.min(cover * 4, Math.max(fit, z));
      setFrameMode(next >= cover - 0.0001 ? "fill" : "fit");
      setZoom(next);
      setPos((p) => clamp(p, next));
    },
    [imgSize, clamp],
  );

  const applyFrameMode = useCallback(
    (mode: "fit" | "fill") => {
      if (!imgSize) return;
      const next =
        mode === "fit"
          ? Math.min(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h)
          : Math.max(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h);
      setFrameMode(mode);
      setZoom(next);
      setPos({ x: 0, y: 0 });
    },
    [imgSize],
  );

  // Keyboard nudging (arrows) + zoom (+/-)
  const onKeyDown = (e: React.KeyboardEvent) => {
    const STEP = e.shiftKey ? 20 : 6;
    if (e.key === "ArrowLeft") {
      setPos((p) => clamp({ x: p.x - STEP, y: p.y }, zoom));
      e.preventDefault();
    } else if (e.key === "ArrowRight") {
      setPos((p) => clamp({ x: p.x + STEP, y: p.y }, zoom));
      e.preventDefault();
    } else if (e.key === "ArrowUp") {
      setPos((p) => clamp({ x: p.x, y: p.y - STEP }, zoom));
      e.preventDefault();
    } else if (e.key === "ArrowDown") {
      setPos((p) => clamp({ x: p.x, y: p.y + STEP }, zoom));
      e.preventDefault();
    } else if (e.key === "+" || e.key === "=") {
      setZoomClamped(zoom * 1.15);
      e.preventDefault();
    } else if (e.key === "-" || e.key === "_") {
      setZoomClamped(zoom * 0.87);
      e.preventDefault();
    }
  };

  const validation = useMemo(() => validateUpload(file, imgSize), [file, imgSize]);
  const canConfirm = !busy && !!src && !!imgSize && validation.level !== "error";

  const handleConfirm = async () => {
    if (!src || !imgSize || !file) return;
    setBusy(true);
    try {
      const OUT = 512;
      const canvas = document.createElement("canvas");
      canvas.width = OUT;
      canvas.height = OUT;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unsupported");

      const img = new Image();
      img.src = src;
      await new Promise((r, j) => {
        img.onload = () => r(null);
        img.onerror = () => j(new Error("image load"));
      });

      const dispW = imgSize.w * zoom;
      const dispH = imgSize.h * zoom;
      const imgTopLeftX = VIEWPORT / 2 - dispW / 2 + pos.x;
      const imgTopLeftY = VIEWPORT / 2 - dispH / 2 + pos.y;
      ctx.fillStyle = "#0a0a0a";
      ctx.fillRect(0, 0, OUT, OUT);
      const outputScale = OUT / VIEWPORT;
      ctx.drawImage(
        img,
        imgTopLeftX * outputScale,
        imgTopLeftY * outputScale,
        dispW * outputScale,
        dispH * outputScale,
      );

      const { encodeAvatarBlob } = await import("@/lib/avatar-encode");
      const { blob, mime } = await encodeAvatarBlob(canvas, 0.9);
      onConfirm(blob, canvas.toDataURL(mime, 0.85));
    } catch (err) {
      const { logAvatarError } = await import("@/lib/avatar-errors");
      logAvatarError("crop", err, { out: 512 });
    } finally {
      setBusy(false);
    }
  };

  const previewSizes: { s: number; label: string; where: string }[] = [
    { s: 28, label: "Feed", where: "in the feed" },
    { s: 44, label: "Profile", where: "profile lists" },
    { s: 64, label: "Card", where: "player card" },
    { s: 96, label: "Onboarding", where: "onboarding hero" },
  ];

  return (
    <AnimatePresence>
      {file && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[var(--z-dialog,110)] grid place-items-center bg-obsidian/85 backdrop-blur-sm"
          onClick={onCancel}
          role="dialog"
          aria-modal="true"
          aria-labelledby="avatar-crop-title"
          aria-describedby="avatar-crop-desc"
        >
          <motion.div
            initial={{ y: 20, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[92vh] w-[min(380px,94vw)] overflow-y-auto rounded-3xl border border-border bg-card p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <p
                id="avatar-crop-title"
                className="font-display text-xs font-bold uppercase tracking-[0.22em] text-emerald-glow"
              >
                Frame your avatar
              </p>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Close and cancel crop"
                className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist transition hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Before / After toggle */}
            <div
              role="tablist"
              aria-label="Preview mode"
              className="mb-3 flex items-center gap-1 rounded-full border border-border bg-background/40 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={showOriginal}
                onClick={() => setShowOriginal(true)}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow",
                  showOriginal ? "bg-muted text-pearl" : "text-mist hover:text-pearl",
                )}
              >
                <EyeOff className="h-3 w-3" /> Before
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={!showOriginal}
                onClick={() => setShowOriginal(false)}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow",
                  !showOriginal ? "bg-emerald-500/90 text-black" : "text-mist hover:text-pearl",
                )}
              >
                <Eye className="h-3 w-3" /> After
              </button>
            </div>

            <div
              className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-border bg-background/40 p-1"
              aria-label="Avatar framing"
            >
              <button
                type="button"
                onClick={() => applyFrameMode("fit")}
                className={cn(
                  "min-h-10 rounded-lg px-3 text-[10px] font-bold uppercase tracking-[0.14em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow",
                  frameMode === "fit"
                    ? "bg-emerald-500/90 text-black"
                    : "text-mist hover:text-pearl",
                )}
              >
                Fit whole photo
              </button>
              <button
                type="button"
                onClick={() => applyFrameMode("fill")}
                className={cn(
                  "min-h-10 rounded-lg px-3 text-[10px] font-bold uppercase tracking-[0.14em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow",
                  frameMode === "fill"
                    ? "bg-emerald-500/90 text-black"
                    : "text-mist hover:text-pearl",
                )}
              >
                Fill the circle
              </button>
            </div>

            {/* Crop / Original viewport */}
            <div
              className="relative mx-auto overflow-hidden rounded-2xl bg-obsidian focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
              style={{ width: VIEWPORT, height: VIEWPORT, touchAction: "none" }}
              onPointerDown={showOriginal ? undefined : onPointerDown}
              onPointerMove={showOriginal ? undefined : onPointerMove}
              onPointerUp={showOriginal ? undefined : onPointerUp}
              onPointerCancel={showOriginal ? undefined : onPointerUp}
              onKeyDown={showOriginal ? undefined : onKeyDown}
              tabIndex={showOriginal ? -1 : 0}
              role="application"
              aria-label="Crop area — drag to reposition, arrow keys to nudge, plus and minus to zoom"
            >
              {src && imgSize ? (
                <img
                  src={src}
                  alt="Selected upload preview"
                  draggable={false}
                  className="pointer-events-none absolute left-1/2 top-1/2 select-none"
                  style={
                    showOriginal
                      ? {
                          maxWidth: "100%",
                          maxHeight: "100%",
                          transform: "translate(-50%, -50%)",
                        }
                      : {
                          width: imgSize.w * zoom,
                          height: imgSize.h * zoom,
                          transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))`,
                        }
                  }
                />
              ) : (
                src && (
                  <img
                    src={src}
                    alt=""
                    className="hidden"
                    onLoad={(e) => {
                      const el = e.currentTarget;
                      setImgSize({ w: el.naturalWidth, h: el.naturalHeight });
                    }}
                  />
                )
              )}

              {!showOriginal && (
                <>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        "radial-gradient(circle at center, transparent 49.2%, rgba(0,0,0,0.82) 50.2%)",
                    }}
                  />
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded-full"
                    style={{
                      boxShadow: `inset 0 0 0 2px ${ringFrom}, inset 0 0 0 4px rgba(0,0,0,0.55), inset 0 0 28px ${ringTo}88, 0 0 0 1px rgba(255,255,255,0.05)`,
                    }}
                  />
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 flex items-center gap-1 rounded-full bg-emerald-500/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-black shadow-lg"
                  >
                    <Check className="h-3 w-3" /> Visible
                  </span>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80"
                  >
                    Dark area · cut off
                  </span>
                </>
              )}

              {showOriginal && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/85"
                >
                  Original upload
                </span>
              )}
            </div>

            {/* Zoom controls */}
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setZoomClamped(zoom * 0.85)}
                aria-label="Zoom out"
                disabled={showOriginal}
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist transition hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-40"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <input
                aria-label="Zoom level"
                type="range"
                min={1}
                max={400}
                disabled={showOriginal}
                value={
                  imgSize
                    ? Math.round(
                        (zoom / Math.max(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h)) * 100,
                      )
                    : 100
                }
                onChange={(e) => {
                  if (!imgSize) return;
                  const cover = Math.max(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h);
                  setZoomClamped((cover * Number(e.target.value)) / 100);
                }}
                className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-40"
              />
              <button
                type="button"
                onClick={() => setZoomClamped(zoom * 1.18)}
                aria-label="Zoom in"
                disabled={showOriginal}
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist transition hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-40"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>

            <p
              id="avatar-crop-desc"
              className="mt-2 text-center text-[11px] leading-relaxed text-mist"
            >
              Only the <span className="font-semibold text-emerald-glow">bright circle</span>{" "}
              becomes your avatar.
              <span className="mt-0.5 block text-mist">
                Drag · slider to zoom · arrow keys to nudge · + / − to zoom
              </span>
            </p>

            {/* Live preview row — every real render size */}
            {src && imgSize && !showOriginal && (
              <div className="mt-4 rounded-2xl border border-border/60 bg-background/30 p-3">
                <p className="mb-2 text-center text-[10px] font-semibold uppercase tracking-[0.18em] text-mist">
                  How it will look everywhere
                </p>
                <div className="flex items-end justify-center gap-3">
                  {previewSizes.map(({ s, label, where }) => {
                    const r = s / VIEWPORT;
                    return (
                      <div key={s} className="flex flex-col items-center gap-1">
                        <div
                          className="relative overflow-hidden rounded-full ring-1 ring-emerald-glow/40"
                          style={{ width: s, height: s }}
                          aria-label={`Preview at ${s} pixels, used ${where}`}
                          role="img"
                        >
                          <img
                            src={src}
                            alt=""
                            draggable={false}
                            className="pointer-events-none absolute left-1/2 top-1/2 select-none"
                            style={{
                              width: imgSize.w * zoom * r,
                              height: imgSize.h * zoom * r,
                              transform: `translate(calc(-50% + ${pos.x * r}px), calc(-50% + ${pos.y * r}px))`,
                            }}
                          />
                        </div>
                        <span className="text-[9px] uppercase tracking-[0.16em] text-mist">
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Friendly validation banner */}
            {validation.message && (
              <div
                role={validation.level === "error" ? "alert" : "status"}
                aria-live="polite"
                className={cn(
                  "mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-relaxed",
                  validation.level === "error" && "border-red-500/40 bg-red-500/10 text-red-200",
                  validation.level === "warn" &&
                    "border-amber-500/40 bg-amber-500/10 text-amber-100",
                  validation.level === "ok" && "border-emerald-glow/30 bg-emerald-500/5 text-mist",
                )}
              >
                {validation.level === "ok" ? (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
                ) : (
                  <AlertTriangle
                    className={cn(
                      "mt-0.5 h-3.5 w-3.5 shrink-0",
                      validation.level === "error" ? "text-red-300" : "text-amber-300",
                    )}
                  />
                )}
                <span className="min-w-0">
                  <span className="block font-semibold">{validation.message}</span>
                  {validation.detail && (
                    <span className="block text-[10.5px] opacity-80">{validation.detail}</span>
                  )}
                  {validation.level === "ok" && file && (
                    <span className="block text-[10.5px] opacity-70">
                      {(file.size / 1024).toFixed(0)} KB
                      {imgSize && ` · ${imgSize.w}×${imgSize.h}px`} · exports 512×512
                    </span>
                  )}
                </span>
              </div>
            )}

            <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-4 border-t border-border bg-card/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 rounded-full border border-border bg-card px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.18em] text-mist transition hover:border-emerald-core/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={!canConfirm}
                aria-disabled={!canConfirm}
                className={cn(
                  "flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-emerald px-4 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow",
                  !canConfirm && "opacity-60",
                )}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Use photo
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
