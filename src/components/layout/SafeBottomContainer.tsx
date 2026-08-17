/**
 * Safe bottom layout primitives.
 *
 * Centralized spacing system so no screen has to hand-roll bottom padding,
 * keyboard offset, or FAB clearance. All primitives compose the same CSS
 * tokens defined in `src/styles.css`:
 *
 *   --bottom-nav-h        height of persistent bottom nav (+ safe-area)
 *   --action-bar-offset   sticky CTA offset above the nav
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
  const extras: string[] = ["var(--bottom-nav-h)", "var(--kb-inset, 0px)"];
  if (withActionBar) extras.push("var(--action-bar-gap)", "3.25rem");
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
