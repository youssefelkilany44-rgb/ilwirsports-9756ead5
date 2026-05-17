/**
 * StickyActionBar — shared sticky bottom action bar for wizard / detail pages.
 *
 * Sits above the persistent bottom navigation using the standard
 * `--action-bar-offset` token (which already accounts for iOS/Android
 * safe-area), and lifts above the on-screen keyboard via `--kb-inset`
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
    return (
      <div
        ref={ref}
        data-sticky-action-bar
        className={cn(
          "fixed inset-x-0 z-30 border-t border-border/60 bg-background/85 px-4 pt-3 pb-3 backdrop-blur-xl transition-[bottom] duration-300 ease-[var(--ease-spring)]",
          className,
        )}
        style={{
          bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))",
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
        <div className={cn("mx-auto flex max-w-2xl gap-2.5", innerClassName)}>
          {children}
        </div>
      </div>
    );
  },
);
StickyActionBar.displayName = "StickyActionBar";
