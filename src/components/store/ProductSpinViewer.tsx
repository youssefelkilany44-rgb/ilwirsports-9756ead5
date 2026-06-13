// 360° spin viewer — drag/touch to scrub, slow idle auto-rotate.
// GPU-only frame swap (no transform/3D). Reduced-motion → first frame static.
// Fails silently to its fallback when no frames are provided.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMotionPreference } from "@/hooks/use-motion-preference";

interface Props {
  frames: string[];
  alt: string;
  className?: string;
}

export function ProductSpinViewer({ frames, alt, className }: Props) {
  const { reduced } = useMotionPreference();
  const [idx, setIdx] = useState(0);
  const [ready, setReady] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const dragRef = useRef<{ x: number; startIdx: number } | null>(null);
  const rafRef = useRef<number | null>(null);

  const safeFrames = useMemo(
    () => frames.filter((u) => typeof u === "string" && u.length > 0),
    [frames],
  );

  // Preload single sequence
  useEffect(() => {
    if (safeFrames.length === 0) return;
    let done = 0;
    let cancelled = false;
    safeFrames.forEach((src) => {
      const img = new Image();
      img.onload = img.onerror = () => {
        if (cancelled) return;
        done += 1;
        if (done >= safeFrames.length) setReady(true);
      };
      img.src = src;
    });
    return () => {
      cancelled = true;
    };
  }, [safeFrames]);

  // Idle auto-rotate (slow, pauses while user interacts or reduced-motion)
  useEffect(() => {
    if (!ready || reduced || interacting || safeFrames.length < 2) return;
    let last = performance.now();
    const PERIOD_MS = 90; // ~11fps idle spin
    const tick = (now: number) => {
      if (now - last >= PERIOD_MS) {
        setIdx((i) => (i + 1) % safeFrames.length);
        last = now;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [ready, reduced, interacting, safeFrames.length]);

  const onDown = (clientX: number) => {
    setInteracting(true);
    dragRef.current = { x: clientX, startIdx: idx };
  };
  const onMove = (clientX: number, width: number) => {
    if (!dragRef.current) return;
    const delta = clientX - dragRef.current.x;
    const perFrame = Math.max(6, width / safeFrames.length);
    const advance = Math.round(delta / perFrame);
    const next =
      (((dragRef.current.startIdx + advance) % safeFrames.length) + safeFrames.length) %
      safeFrames.length;
    setIdx(next);
  };
  const onUp = () => {
    dragRef.current = null;
    // small grace so we don't insta-spin
    setTimeout(() => setInteracting(false), 1200);
  };

  if (safeFrames.length === 0) return null;
  const current = safeFrames[reduced ? 0 : idx] ?? safeFrames[0];

  return (
    <div
      className={`relative aspect-square w-full overflow-hidden rounded-3xl bg-gradient-to-br from-graphite to-card ring-1 ring-border ${
        className ?? ""
      }`}
      onMouseDown={(e) => onDown(e.clientX)}
      onMouseMove={(e) => {
        if (!dragRef.current) return;
        const w = (e.currentTarget as HTMLDivElement).clientWidth;
        onMove(e.clientX, w);
      }}
      onMouseUp={onUp}
      onMouseLeave={onUp}
      onTouchStart={(e) => onDown(e.touches[0].clientX)}
      onTouchMove={(e) => {
        const w = (e.currentTarget as HTMLDivElement).clientWidth;
        onMove(e.touches[0].clientX, w);
      }}
      onTouchEnd={onUp}
      role="img"
      aria-label={`${alt} — 360° viewer`}
    >
      <img
        src={current}
        alt={alt}
        draggable={false}
        className="h-full w-full select-none object-cover will-change-[opacity]"
        style={{ pointerEvents: "none" }}
      />
      {!reduced && safeFrames.length > 1 && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-onyx/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.25em] text-amber-200 ring-1 ring-amber-400/30 backdrop-blur-md">
          Drag to spin · 360°
        </div>
      )}
    </div>
  );
}
