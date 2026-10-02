/**
 * Safe bottom layout primitives.
 *
 * Centralized spacing system so no screen has to hand-roll bottom padding,
 * keyboard offset, or FAB clearance. All primitives compose the same CSS
 * tokens defined in `src/styles.css`:
 *
 *   --bottom-nav-h        height of persistent bottom nav (+ safe-area)
 *   --action-bar-offset   where sticky CTAs dock: the nav height, or 0px
 *                         when no nav is rendered (no see-through gap)
 *   --action-bar-safe-inset  home-indicator inset a docked bar pads itself
 *   --fab-offset          floating button offset above the nav
 *   --fab-clearance       extra scroll padding so content clears the FAB
 *   --kb-inset            current on-screen keyboard height (see useKeyboardInset)
 *
 * Use these wrappers everywhere instead of duplicating fixed/sticky math.
 */
import * as React from "react";
import { cn } from "@/lib/utils";

/** Page wrapper that adds bottom scroll padding so content never hides
 *  under the nav, FAB, sticky CTA bar, or on-screen keyboard. */
export const SafeScrollPadding = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    /** Reserve space for a sticky action bar at the bottom. */
    withActionBar?: boolean;
    /** Reserve space for a floating action button. */
    withFab?: boolean;
  }
>(({ className, style, withActionBar, withFab, ...rest }, ref) => {
  // With a sticky bar, reserve from where the bar docks (on the nav, or the
  // screen edge on nav-less routes) plus the bar's own safe-area padding and
  // a typical two-row bar height.
  const extras: string[] = withActionBar
    ? ["var(--action-bar-offset)", "var(--action-bar-safe-inset, 0px)", "var(--kb-inset, 0px)", "5rem"]
    : ["var(--bottom-nav-h)", "var(--kb-inset, 0px)"];
  if (withFab) extras.push("var(--fab-clearance)");
  const paddingBottom = `calc(${extras.join(" + ")} + 1rem)`;
  return (
    <div
      ref={ref}
      className={cn("relative", className)}
      style={{ paddingBottom, ...style }}
      {...rest}
    />
  );
});
SafeScrollPadding.displayName = "SafeScrollPadding";

/** A bottom region that lifts above the keyboard automatically. Use as a
 *  parent for sticky CTAs that should never overlap inputs. */
export const KeyboardAwareBottomSpacing = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, style, ...rest }, ref) => (
  <div
    ref={ref}
    className={cn("transition-[padding] duration-300 ease-[var(--ease-spring)]", className)}
    style={{ paddingBottom: "var(--kb-inset, 0px)", ...style }}
    {...rest}
  />
));
KeyboardAwareBottomSpacing.displayName = "KeyboardAwareBottomSpacing";

/** Spacer block matching the FAB clearance. Drop at the bottom of forms /
 *  lists so the last item sits above the floating button without overlap. */
export function FloatingActionOffset({ extra = 0 }: { extra?: number }) {
  return <div aria-hidden style={{ height: `calc(var(--fab-clearance) + ${extra}px)` }} />;
}

/** Full-bleed safe bottom container — like StickyActionBar but for arbitrary
 *  content (e.g. an inline confirmation row above the nav). */
export const SafeBottomContainer = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, style, children, ...rest }, ref) => (
  <div
    ref={ref}
    className={cn(
      "fixed inset-x-0 z-30 px-4 transition-[bottom] duration-300 ease-[var(--ease-spring)]",
      className,
    )}
    style={{
      bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))",
      paddingBottom: "var(--action-bar-safe-inset, 0px)",
      ...style,
    }}
    {...rest}
  >
    <div className="mx-auto w-full max-w-screen-sm md:max-w-2xl lg:max-w-4xl xl:max-w-5xl">
      {children}
    </div>
  </div>
));
SafeBottomContainer.displayName = "SafeBottomContainer";
