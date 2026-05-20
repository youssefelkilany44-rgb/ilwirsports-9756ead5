import { motion } from "framer-motion";
import type { ReactNode } from "react";

/**
 * Ultra-light page transition: opacity-only fade, ~120ms.
 * Heavier transforms (y, scale) were causing perceptible lag on tab
 * switches because the entire route subtree is repainted/composited.
 * Cached data + opacity-only keeps switching feeling instant.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.12, ease: "easeOut" }}
      style={{ willChange: "opacity" }}
    >
      {children}
    </motion.div>
  );
}
