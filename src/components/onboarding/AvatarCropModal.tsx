import { useEffect, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X, ZoomIn, ZoomOut, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Premium square avatar cropper. Square output @ 512×512, JPEG.
 * Drag to reposition, slider/buttons to zoom. Touch + mouse supported.
 *
 * Renders a 280px square viewport with a circular mask overlay so the user
 * sees exactly what their round avatar will look like. The result Blob is
 * delivered via onConfirm so the parent can rebuild a `File`.
 */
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
  const [busy, setBusy] = useState(false);
  const draggingRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const VIEWPORT = 280;

  // Load file -> data URL
  useEffect(() => {
    if (!file) {
      setSrc(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setSrc(reader.result as string);
    reader.readAsDataURL(file);
  }, [file]);

  // Initialize cover-fit when image dimensions known.
  useEffect(() => {
    if (!imgSize) return;
    const cover = Math.max(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h);
    setZoom(cover);
    setPos({ x: 0, y: 0 });
  }, [imgSize]);

  // Clamp pan so image always covers the viewport.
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
    setPos(clamp({ x: d.baseX + (e.clientX - d.startX), y: d.baseY + (e.clientY - d.startY) }, zoom));
  };
  const onPointerUp = () => {
    draggingRef.current = null;
  };

  const setZoomClamped = (z: number) => {
    if (!imgSize) return;
    const cover = Math.max(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h);
    const next = Math.min(cover * 4, Math.max(cover, z));
    setZoom(next);
    setPos((p) => clamp(p, next));
  };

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

      // The viewport center is at (VIEWPORT/2, VIEWPORT/2). The image origin
      // is centered then offset by (pos.x, pos.y), scaled by `zoom`.
      // We need the source rectangle to map onto the OUT×OUT output.
      const scale = OUT / VIEWPORT;
      const dispW = imgSize.w * zoom;
      const dispH = imgSize.h * zoom;
      // Position of image's top-left within viewport (px).
      const imgTopLeftX = VIEWPORT / 2 - dispW / 2 + pos.x;
      const imgTopLeftY = VIEWPORT / 2 - dispH / 2 + pos.y;
      // Source rect (in original image pixels) that lands inside viewport.
      const srcX = (-imgTopLeftX) / zoom;
      const srcY = (-imgTopLeftY) / zoom;
      const srcSize = VIEWPORT / zoom;

      ctx.fillStyle = "#0a0a0a";
      ctx.fillRect(0, 0, OUT, OUT);
      ctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, OUT, OUT);

      // Prefer WebP (smaller, sharper). Fall back to JPEG when the browser
      // encoder returns null for image/webp. Output is always 512×512 square.
      const encode = (type: string, q: number) =>
        new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), type, q));
      let blob = await encode("image/webp", 0.9);
      let mime: "image/webp" | "image/jpeg" = "image/webp";
      if (!blob) {
        blob = await encode("image/jpeg", 0.9);
        mime = "image/jpeg";
      }
      if (!blob) throw new Error("toBlob failed");
      onConfirm(blob, canvas.toDataURL(mime, 0.85));
    } catch (err) {
      const { logAvatarError } = await import("@/lib/avatar-errors");
      logAvatarError("crop", err, { out: 512 });
      // leave busy off so user can retry
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {file && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 grid place-items-center bg-obsidian/85 backdrop-blur-sm"
          onClick={onCancel}
        >
          <motion.div
            initial={{ y: 20, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-[min(360px,92vw)] rounded-3xl border border-border bg-card p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="font-display text-xs font-bold uppercase tracking-[0.22em] text-emerald-glow">
                Frame your avatar
              </p>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Cancel crop"
                className="grid h-7 w-7 place-items-center rounded-full border border-border text-mist hover:text-pearl"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Crop viewport */}
            <div
              className="relative mx-auto overflow-hidden rounded-2xl bg-obsidian"
              style={{ width: VIEWPORT, height: VIEWPORT, touchAction: "none" }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {src && imgSize ? (
                <img
                  src={src}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute left-1/2 top-1/2 select-none"
                  style={{
                    width: imgSize.w * zoom,
                    height: imgSize.h * zoom,
                    transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))`,
                  }}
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
              {/* Circular mask overlay */}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "radial-gradient(circle at center, transparent 49.5%, rgba(0,0,0,0.65) 50%)",
                }}
              />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-2 rounded-full"
                style={{
                  boxShadow: `inset 0 0 0 2px ${ringFrom}cc, inset 0 0 24px ${ringTo}66`,
                }}
              />
              {/* Face-safe guide: keep your face inside this dashed circle */}
              <span
                aria-hidden
                className="pointer-events-none absolute rounded-full border border-dashed border-white/35"
                style={{
                  left: "50%",
                  top: "46%",
                  width: VIEWPORT * 0.46,
                  height: VIEWPORT * 0.46,
                  transform: "translate(-50%, -50%)",
                }}
              />
              <span
                aria-hidden
                className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/85"
              >
                Keep face in circle
              </span>
            </div>

            {/* Zoom controls */}
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setZoomClamped(zoom * 0.85)}
                aria-label="Zoom out"
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist hover:text-pearl"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <input
                aria-label="Zoom"
                type="range"
                min={1}
                max={400}
                value={imgSize ? Math.round((zoom / Math.max(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h)) * 100) : 100}
                onChange={(e) => {
                  if (!imgSize) return;
                  const cover = Math.max(VIEWPORT / imgSize.w, VIEWPORT / imgSize.h);
                  setZoomClamped((cover * Number(e.target.value)) / 100);
                }}
                className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-emerald-500"
              />
              <button
                type="button"
                onClick={() => setZoomClamped(zoom * 1.18)}
                aria-label="Zoom in"
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist hover:text-pearl"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-center text-[11px] text-mist">
              Drag to reposition · pinch / slider to zoom
            </p>

            {/* Live preview row — how it renders everywhere */}
            {src && imgSize && (
              <div className="mt-3 flex items-end justify-center gap-3">
                {[28, 44, 64].map((s) => {
                  const r = s / VIEWPORT;
                  return (
                    <div key={s} className="flex flex-col items-center gap-1">
                      <div
                        className="relative overflow-hidden rounded-full ring-1 ring-white/15"
                        style={{ width: s, height: s }}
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
                      <span className="text-[9px] uppercase tracking-[0.16em] text-mist/70">
                        {s === 28 ? "Feed" : s === 44 ? "Profile" : "Card"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 rounded-full border border-border bg-card px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.18em] text-mist hover:border-emerald-core/40"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={busy || !src || !imgSize}
                className={cn(
                  "flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-emerald px-4 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft transition active:scale-[0.98]",
                  (busy || !src || !imgSize) && "opacity-60",
                )}
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Use photo
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
