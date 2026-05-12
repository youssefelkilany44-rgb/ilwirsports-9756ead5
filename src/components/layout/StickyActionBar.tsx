/**
 * StickyActionBar — shared sticky bottom action bar for wizard / detail pages.
 *
 * Sits above the persistent bottom navigation using the standard
 * `--action-bar-offset` token (which already accounts for iOS/Android
 * safe-area). Soft top shadow keeps it readable on dark backgrounds without
 * looking heavy. Use this instead of duplicating fixed-bottom containers.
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
        className={cn(
          "fixed inset-x-0 z-30 border-t border-border/60 bg-background/85 px-4 pt-3 pb-3 backdrop-blur-xl",
          className,
        )}
        style={{
          bottom: "var(--action-bar-offset)",
          boxShadow: "var(--action-bar-shadow)",
        }}
        {...rest}
      >
        <div className={cn("mx-auto flex max-w-2xl gap-2.5", innerClassName)}>
          {children}
        </div>
      </div>
    );
  },
);
StickyActionBar.displayName = "StickyActionBar";
