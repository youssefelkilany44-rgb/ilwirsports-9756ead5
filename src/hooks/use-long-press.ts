import { useCallback, useRef } from "react";

type Opts = {
  ms?: number;
  onLongPress: () => void;
  onClick?: () => void;
};

/**
 * Tiny long-press hook compatible with both touch and mouse.
 * Cancels long-press on move > 8px so swipes / scrolls don't trigger it.
 * Falls back to onClick if no long-press fired.
 */
export function useLongPress({ ms = 450, onLongPress, onClick }: Opts) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  const clear = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const begin = (x: number, y: number) => {
    fired.current = false;
    start.current = { x, y };
    clear();
    timer.current = setTimeout(() => {
      fired.current = true;
      onLongPress();
    }, ms);
  };

  return {
    onPointerDown: (e: React.PointerEvent) => begin(e.clientX, e.clientY),
    onPointerMove: (e: React.PointerEvent) => {
      if (!start.current) return;
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) clear();
    },
    onPointerUp: () => {
      clear();
      if (!fired.current) onClick?.();
    },
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}
