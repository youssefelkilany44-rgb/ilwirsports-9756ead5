/**
 * StickyActionBar — shared sticky bottom action bar for wizard / detail pages.
 *
 * Docks via `--action-bar-offset`: directly on top of the bottom nav when it
 * is rendered, at the screen edge (0px) when it is not. Never a see-through
 * gap. `--action-bar-pad-bottom` absorbs the home-indicator inset inside the
 * bar on nav-less routes. Lifts above the on-screen keyboard via `--kb-inset`
 * (set by useKeyboardInset, mounted globally in __root).
 *
 * Visual treatment: glass background, soft top shadow, gradient fade so the
 * content above doesn't visually collide with the CTAs.
 */
import * as React from "react";
import { cn } from "@/lib/utils";

export interface StickyActionBarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Optional max width for inner row (defaults to max-w-2xl). */
  innerClassName?: string;
}

export const StickyActionBar = React.forwardRef<HTMLDivElement, StickyActionBarProps>(
  ({ className, innerClassName, children, ...rest }, ref) => {
    const barRef = React.useRef<HTMLDivElement | null>(null);

    // Publish the bar's real height as --sticky-action-bar-h while it is mounted.
    // Floating overlays (the playbook pill, the Ask pill, the FAB) add that var to
    // their bottom offset, so they lift above the primary CTA instead of covering
    // it. The height is content-driven - the join bar grows when its price line
    // appears - so it is measured, never guessed, and republished on resize.
    React.useEffect(() => {
      const el = barRef.current;
      if (!el || typeof window === "undefined") return;
      const root = document.documentElement;
      const publish = () => {
        root.style.setProperty("--sticky-action-bar-h", `${Math.round(el.getBoundingClientRect().height)}px`);
      };
      publish();
      const ro = new ResizeObserver(publish);
      ro.observe(el);
      return () => {
        ro.disconnect();
        root.style.removeProperty("--sticky-action-bar-h");
      };
    }, []);

    return (
      <div
        ref={(node) => {
          barRef.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) (ref as { current: HTMLDivElement | null }).current = node;
        }}
        data-sticky-action-bar
        className={cn(
          "fixed inset-x-0 z-30 border-t border-border/60 bg-background/85 px-4 pt-3 backdrop-blur-xl transition-[bottom] duration-300 ease-[var(--ease-spring)]",
          className,
        )}
        style={{
          bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))",
          paddingBottom: "var(--action-bar-pad-bottom)",
          boxShadow: "var(--action-bar-shadow)",
        }}
        {...rest}
      >
        {/* Premium gradient fade so content above breathes into the bar */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-8 h-8"
          style={{
            background:
              "linear-gradient(to top, color-mix(in oklab, var(--background) 85%, transparent), transparent)",
          }}
        />
        {/* Emerald edge glow */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-px h-px"
          style={{
            background:
              "linear-gradient(90deg, transparent, color-mix(in oklab, var(--emerald-glow) 55%, transparent), transparent)",
          }}
        />
        <div className={cn("mx-auto flex max-w-2xl gap-2.5", innerClassName)}>{children}</div>
      </div>
    );
  },
);
StickyActionBar.displayName = "StickyActionBar";
