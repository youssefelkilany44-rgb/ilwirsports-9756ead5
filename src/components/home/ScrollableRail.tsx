import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useHorizontalDragScroll } from "@/hooks/use-horizontal-drag-scroll";

export function ScrollableRail({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { reduced } = useMotionPreference();
  const scrollRef = useHorizontalDragScroll<HTMLDivElement>();
  const [hasScrolled, setHasScrolled] = React.useState(false);

  const onScroll = React.useCallback(() => {
    setHasScrolled((prev) => {
      if (!prev) return true;
      return prev;
    });
  }, []);

  return (
    <div className="relative">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className={cn(className)}
      >
        {children}
      </div>
      <AnimatePresence>
        {!hasScrolled && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.4 }}
            className="pointer-events-none absolute inset-y-0 right-0 z-10 flex w-14 items-center justify-end pr-2"
            aria-hidden
          >
            <div className="absolute inset-0 bg-gradient-to-l from-background via-background/70 to-transparent" />
            <motion.div
              animate={reduced ? {} : { x: [0, 3, 0] }}
              transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
              className="relative rounded-full border border-border/60 bg-card/70 p-1 shadow-elegant backdrop-blur-sm"
            >
              <ChevronRight className="h-3 w-3 text-mist/70" />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
