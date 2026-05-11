import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { ease, dur } from "@/lib/motion";

export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.995 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.995 }}
      transition={{ duration: dur.base, ease: ease.spring }}
    >
      {children}
    </motion.div>
  );
}
