/**
 * Price number for /membership.
 *
 * The server HTML must contain the real number (Google and AI crawlers do not
 * run JS, and AnimatePresence used to render nothing during SSR, leaving a bare
 * "RM/mo"). The first render is therefore a plain visible <span>; after mount
 * the animated span takes over, so the live in-browser behaviour is unchanged.
 */
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";

export function CountUpNumber({ value }: { value: number }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <span className="inline-block tabular-nums">{value}</span>;
  }

  return (
    <AnimatePresence mode="popLayout">
      <motion.span
        key={value}
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: -12, opacity: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="inline-block tabular-nums"
      >
        {value}
      </motion.span>
    </AnimatePresence>
  );
}
