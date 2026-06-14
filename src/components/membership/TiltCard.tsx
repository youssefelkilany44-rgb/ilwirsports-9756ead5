/**
 * Pointer-tracked 3D tilt card. Interaction-only (no ambient loops) so it
 * respects the ILWIR static-premium motion policy. Reduced-motion → tilt
 * disabled (card stays flat). Mobile: touch tracking works the same as mouse.
 * GPU-friendly: only transforms.
 */
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { useCallback, useRef, type ReactNode } from "react";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { cn } from "@/lib/utils";

export function TiltCard({
  children,
  className,
  intensity = 10,
  initialTiltY = 0,
}: {
  children: ReactNode;
  className?: string;
  /** Max degrees of tilt at edges. */
  intensity?: number;
  /** Resting tilt — used to pre-tilt the "Most Popular" card. */
  initialTiltY?: number;
}) {
  const { reduced } = useMotionPreference();
  const ref = useRef<HTMLDivElement | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(initialTiltY / intensity);

  const sx = useSpring(x, { stiffness: 220, damping: 22, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 220, damping: 22, mass: 0.4 });

  const rotateX = useTransform(sx, (v) => (reduced ? 0 : -v * intensity));
  const rotateY = useTransform(sy, (v) => (reduced ? 0 : v * intensity));

  const handle = useCallback(
    (clientX: number, clientY: number) => {
      if (reduced) return;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const nx = (clientY - r.top) / r.height - 0.5;
      const ny = (clientX - r.left) / r.width - 0.5;
      x.set(nx);
      y.set(ny);
    },
    [reduced, x, y],
  );

  return (
    <motion.div
      ref={ref}
      onMouseMove={(e) => handle(e.clientX, e.clientY)}
      onMouseLeave={() => {
        x.set(0);
        y.set(initialTiltY / intensity);
      }}
      onTouchMove={(e) => {
        const t = e.touches[0];
        if (t) handle(t.clientX, t.clientY);
      }}
      onTouchEnd={() => {
        x.set(0);
        y.set(initialTiltY / intensity);
      }}
      style={{
        rotateX,
        rotateY,
        transformPerspective: 1000,
        transformStyle: "preserve-3d",
      }}
      className={cn("will-change-transform", className)}
    >
      {children}
    </motion.div>
  );
}
