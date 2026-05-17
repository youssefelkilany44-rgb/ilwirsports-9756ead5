/**
 * FloatingActionContainer — reusable wrapper that positions one or more
 * floating actions (FABs, quick-toggles, inline pills) above the bottom
 * tab bar with the correct safe-area + keyboard-aware offset.
 *
 * Use this when you need to stack multiple floating elements, or when you
 * want the glass separation layer (subtle gradient fade) to visually lift
 * the actions off the page. Single-button screens can keep using
 * <FloatingActionButton /> directly — it composes the same tokens.
 *
 * Positioning math:
 *   bottom = --fab-offset (already accounts for --bottom-nav-h + safe-area)
 *          + --kb-inset    (lifts above on-screen keyboard)
 */
import * as React from "react";
import { cn } from "@/lib/utils";

export type FloatingActionAlign = "right" | "left" | "center";

export interface FloatingActionContainerProps
  extends React.HTMLAttributes<HTMLDivElement> {
  /** Horizontal alignment within the safe area. Default `right`. */
  align?: FloatingActionAlign;
  /** Stack direction when multiple children are provided. Default `column`. */
  direction?: "row" | "column";
  /** Show the soft gradient haze behind the actions for separation. */
  withGlassSeparation?: boolean;
  /** Hide without unmounting (e.g. when a sheet is open). */
  hidden?: boolean;
  /** Override the bottom offset expression. */
  bottomOffset?: string;
  /** Z-index. Defaults to 25 so it sits below sticky CTA bars (z-30). */
  z?: number;
}

const alignClass: Record<FloatingActionAlign, string> = {
  right: "items-end pr-[max(env(safe-area-inset-right),1rem)]",
  left: "items-start pl-[max(env(safe-area-inset-left),1rem)]",
  center: "items-center px-4",
};

export const FloatingActionContainer = React.forwardRef<
  HTMLDivElement,
  FloatingActionContainerProps
>(
  (
    {
      className,
      align = "right",
      direction = "column",
      withGlassSeparation = false,
      hidden = false,
      bottomOffset,
      z = 25,
      style,
      children,
      ...rest
    },
    ref,
  ) => {
    const offset =
      bottomOffset ?? "calc(var(--fab-offset) + var(--kb-inset, 0px))";
    return (
      <div
        ref={ref}
        data-floating-action-container
        aria-hidden={hidden || undefined}
        className={cn(
          "pointer-events-none fixed inset-x-0 flex w-full transition-[bottom,opacity] duration-300 ease-[var(--ease-spring)]",
          alignClass[align],
          hidden && "pointer-events-none opacity-0",
          className,
        )}
        style={{ bottom: offset, zIndex: z, ...style }}
        {...rest}
      >
        {withGlassSeparation && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-12 h-16"
            style={{
              background:
                "radial-gradient(60% 100% at 50% 100%, color-mix(in oklab, var(--background) 75%, transparent), transparent 70%)",
            }}
          />
        )}
        <div
          className={cn(
            "pointer-events-auto flex gap-3",
            direction === "row" ? "flex-row items-center" : "flex-col items-end",
            align === "left" && direction === "column" && "items-start",
            align === "center" && direction === "column" && "items-center",
          )}
        >
          {children}
        </div>
      </div>
    );
  },
);
FloatingActionContainer.displayName = "FloatingActionContainer";
