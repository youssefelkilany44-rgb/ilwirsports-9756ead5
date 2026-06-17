/**
 * Drag-to-reply wrapper. Wraps a chat bubble; horizontal drag past the
 * threshold (~56px) triggers `onReply`. The bubble translates with the
 * drag, then snaps back. Long-press inside the wrapper still bubbles up
 * because we only commit pointermove gestures that pass a directional
 * threshold; vertical scroll is preserved.
 *
 * Direction: `mine` messages can be swiped LEFT-to-reply; others' messages
 * are swiped RIGHT-to-reply (matches WhatsApp).
 */
import { useRef, useState } from "react";
import { CornerUpLeft } from "lucide-react";

const THRESHOLD = 56;
const MAX = 80;

export function SwipeToReply({
  children,
  mine,
  onReply,
  disabled,
}: {
  children: React.ReactNode;
  mine: boolean;
  onReply: () => void;
  disabled?: boolean;
}) {
  const [dx, setDx] = useState(0);
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const active = useRef(false);

  function onPointerDown(e: React.PointerEvent) {
    if (disabled) return;
    startX.current = e.clientX;
    startY.current = e.clientY;
    active.current = false;
  }
  function onPointerMove(e: React.PointerEvent) {
    if (disabled || startX.current == null || startY.current == null) return;
    const rawDx = e.clientX - startX.current;
    const rawDy = e.clientY - startY.current;
    // Only engage once horizontal dominates and we cross 8px
    if (!active.current) {
      if (Math.abs(rawDx) < 8) return;
      if (Math.abs(rawDy) > Math.abs(rawDx)) {
        startX.current = null;
        return;
      }
      active.current = true;
    }
    const dir = mine ? -1 : 1;
    const clamped = Math.max(0, Math.min(MAX, rawDx * dir));
    setDx(clamped * dir);
  }
  function onPointerUp() {
    if (active.current && Math.abs(dx) >= THRESHOLD) {
      onReply();
    }
    startX.current = null;
    startY.current = null;
    active.current = false;
    setDx(0);
  }

  const showIcon = Math.abs(dx) > 12;

  return (
    <div className="relative">
      {showIcon && (
        <div
          className={`pointer-events-none absolute top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-emerald-core/20 text-emerald-glow ${
            mine ? "right-2" : "left-2"
          }`}
          style={{ opacity: Math.min(1, Math.abs(dx) / THRESHOLD) }}
        >
          <CornerUpLeft className="h-4 w-4" />
        </div>
      )}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{
          transform: `translateX(${dx}px)`,
          transition: dx === 0 ? "transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)" : "none",
          touchAction: "pan-y",
        }}
      >
        {children}
      </div>
    </div>
  );
}
