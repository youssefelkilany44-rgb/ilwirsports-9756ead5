import { useEffect, useRef, useState } from "react";

type Props = {
  src: string;
  alt?: string;
};

/**
 * Lightweight pinch-zoom + pan for the lightbox.
 * - Two-finger pinch to scale (1x..4x)
 * - One-finger drag to pan when zoomed in
 * - Double-tap to toggle 1x ↔ 2.5x
 * - GPU-friendly (transform only). No external deps.
 * - When at 1x, vertical/horizontal gestures fall through so the parent
 *   swipe-to-navigate keeps working.
 */
export function PinchZoomImage({ src, alt = "" }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState({ scale: 1, x: 0, y: 0 });
  const stateRef = useRef(state);
  stateRef.current = state;

  // Active pointers
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gesture = useRef<{
    startDist: number;
    startScale: number;
    startCenter: { x: number; y: number };
    startOffset: { x: number; y: number };
  } | null>(null);

  // Reset zoom whenever the source changes
  useEffect(() => {
    setState({ scale: 1, x: 0, y: 0 });
  }, [src]);

  const lastTap = useRef(0);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const onPointerDown = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.current.size === 2) {
        const pts = Array.from(pointers.current.values());
        const dx = pts[0].x - pts[1].x;
        const dy = pts[0].y - pts[1].y;
        gesture.current = {
          startDist: Math.hypot(dx, dy),
          startScale: stateRef.current.scale,
          startCenter: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
          startOffset: { x: stateRef.current.x, y: stateRef.current.y },
        };
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointers.current.has(e.pointerId)) return;
      const prev = pointers.current.get(e.pointerId)!;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Pinch
      if (pointers.current.size === 2 && gesture.current) {
        const pts = Array.from(pointers.current.values());
        const dx = pts[0].x - pts[1].x;
        const dy = pts[0].y - pts[1].y;
        const dist = Math.hypot(dx, dy);
        const ratio = dist / gesture.current.startDist;
        const nextScale = Math.max(1, Math.min(4, gesture.current.startScale * ratio));
        setState((s) => ({ ...s, scale: nextScale }));
        return;
      }

      // Pan (only when zoomed in, otherwise let parent handle swipe)
      if (pointers.current.size === 1 && stateRef.current.scale > 1.02) {
        e.preventDefault();
        e.stopPropagation();
        const ddx = e.clientX - prev.x;
        const ddy = e.clientY - prev.y;
        setState((s) => ({ ...s, x: s.x + ddx, y: s.y + ddy }));
      }
    };

    const endPointer = (e: PointerEvent) => {
      pointers.current.delete(e.pointerId);
      if (pointers.current.size < 2) gesture.current = null;

      // Double-tap toggle (only with no remaining pointers)
      if (pointers.current.size === 0) {
        const now = Date.now();
        if (now - lastTap.current < 280) {
          setState((s) =>
            s.scale > 1.05 ? { scale: 1, x: 0, y: 0 } : { scale: 2.5, x: 0, y: 0 },
          );
          lastTap.current = 0;
        } else {
          lastTap.current = now;
        }
      }
    };

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", endPointer);
    el.addEventListener("pointercancel", endPointer);
    return () => {
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", endPointer);
      el.removeEventListener("pointercancel", endPointer);
    };
  }, []);

  const zoomed = state.scale > 1.02;

  return (
    <div
      ref={wrapRef}
      className="grid h-full w-full place-items-center overflow-hidden"
      style={{ touchAction: zoomed ? "none" : "pan-y" }}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        loading="eager"
        className="max-h-full max-w-full select-none rounded-2xl object-contain shadow-depth-3"
        style={{
          transform: `translate3d(${state.x}px, ${state.y}px, 0) scale(${state.scale})`,
          transition: pointers.current.size ? "none" : "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)",
          willChange: "transform",
        }}
      />
    </div>
  );
}
