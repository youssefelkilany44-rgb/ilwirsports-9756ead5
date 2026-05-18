import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronRight, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useHorizontalDragScroll } from "@/hooks/use-horizontal-drag-scroll";

function getDismissed(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function setDismissed(key: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // storage may be unavailable in private mode
  }
}

export function ScrollableRail({
  children,
  className,
  ariaLabel = "Scrollable session rail",
  storageKey,
}: {
  children: React.ReactNode;
  className?: string;
  ariaLabel?: string;
  storageKey: string;
}) {
  const { reduced } = useMotionPreference();
  const scrollRef = useHorizontalDragScroll<HTMLDivElement>();
  const [hasScrolled, setHasScrolled] = React.useState(() => getDismissed(storageKey));
  const [canLeft, setCanLeft] = React.useState(false);
  const [canRight, setCanRight] = React.useState(false);

  const updateEdges = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setCanLeft(el.scrollLeft > 2);
    setCanRight(el.scrollLeft < max - 2);
  }, [scrollRef]);

  React.useEffect(() => {
    updateEdges();
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(updateEdges);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateEdges, scrollRef]);

  const onScroll = React.useCallback(() => {
    setHasScrolled((prev) => {
      if (!prev) setDismissed(storageKey);
      return true;
    });
    updateEdges();
  }, [updateEdges, storageKey]);

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const amount = Math.max(240, Math.round(el.clientWidth * 0.8));
    el.scrollBy({ left: dir * amount, behavior: reduced ? "auto" : "smooth" });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      scrollByDir(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      scrollByDir(-1);
    }
  };

  return (
    <div className="relative group/rail" role="region" aria-label={ariaLabel}>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        tabIndex={0}
        className={cn(
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-md",
          className,
        )}
      >
        {children}
      </div>

      <button
        type="button"
        onClick={() => scrollByDir(-1)}
        disabled={!canLeft}
        aria-label="Scroll left"
        className="absolute left-1 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border/60 bg-card/80 text-pearl shadow-elegant backdrop-blur-sm transition-opacity hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-0 md:flex"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => scrollByDir(1)}
        disabled={!canRight}
        aria-label="Scroll right"
        className="absolute right-1 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border/60 bg-card/80 text-pearl shadow-elegant backdrop-blur-sm transition-opacity hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-0 md:flex"
      >
        <ChevronRight className="h-4 w-4" />
      </button>

      <AnimatePresence>
        {!hasScrolled && canRight && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.4 }}
            className="pointer-events-none absolute inset-y-0 right-0 z-10 flex w-14 items-center justify-end pr-2 md:hidden"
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
