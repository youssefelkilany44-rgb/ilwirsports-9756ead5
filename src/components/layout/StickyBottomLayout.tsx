/**
 * StickyBottomLayout — the single reusable container for ANY element that
 * sticks to the bottom of the viewport (sticky CTAs, chat composers, sticky
 * inputs, share panels, inline confirmations).
 *
 * It centralizes:
 *   - docking                      (--action-bar-offset: on the nav, or 0px
 *                                   at the screen edge when no nav renders)
 *   - home-indicator safe area     (--action-bar-pad-bottom, inside the bar)
 *   - on-screen keyboard offset    (--kb-inset, set by useKeyboardInset)
 *   - glass separation layer       (gradient fade + emerald hairline)
 *   - spring transition            so the layer lifts smoothly with keyboard
 *
 * Use this everywhere instead of hand-rolling `fixed inset-x-0 bottom-X`
 * styles. Per-screen styling lives in the children, never in positioning.
 */
import * as React from "react";
import { cn } from "@/lib/utils";

export type StickyBottomVariant = "cta" | "composer" | "glass" | "raw";

export interface StickyBottomLayoutProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Visual treatment. `cta` matches StickyActionBar; `composer` matches the
   *  chat composer; `glass` is a translucent shell; `raw` strips all chrome. */
  variant?: StickyBottomVariant;
  /** Show the soft gradient fade above the bar (default true). */
  withFade?: boolean;
  /** Show the emerald hairline glow on the top edge (default true). */
  withEdgeGlow?: boolean;
  /** Override the bottom offset expression. Defaults to action-bar-offset
   *  plus keyboard inset. */
  bottomOffset?: string;
  /** Tailwind classes for the inner content row. */
  innerClassName?: string;
  /** Z-index. Defaults to 30. Use higher for above modals. */
  z?: number;
}

const variantShell: Record<StickyBottomVariant, string> = {
  cta: "border-t border-border/60 bg-background/85 px-4 pt-3 backdrop-blur-xl",
  composer: "border-t border-emerald-glow/15 bg-onyx/70 px-3 pt-2.5 backdrop-blur-md",
  glass: "bg-background/60 px-4 pt-3 backdrop-blur-xl",
  raw: "",
};

/** Bottom padding per variant. On nav-less routes the bar docks at the screen
 *  edge, so --action-bar-safe-inset (env inset there, 0 above the nav) makes
 *  the bar itself cover the home indicator — never a see-through strip. */
const variantPadBottom: Record<StickyBottomVariant, string | undefined> = {
  cta: "var(--action-bar-pad-bottom)",
  composer: "max(var(--action-bar-safe-inset, 0px), 0.625rem)",
  glass: "var(--action-bar-pad-bottom)",
  raw: undefined,
};

export const StickyBottomLayout = React.forwardRef<HTMLDivElement, StickyBottomLayoutProps>(
  (
    {
      className,
      innerClassName,
      variant = "cta",
      withFade = true,
      withEdgeGlow = true,
      bottomOffset,
      z = 30,
      style,
      children,
      ...rest
    },
    ref,
  ) => {
    const offset = bottomOffset ?? "calc(var(--action-bar-offset) + var(--kb-inset, 0px))";
    const barRef = React.useRef<HTMLDivElement | null>(null);

    // Publish the bar's real height as --sticky-action-bar-h while it is mounted,
    // exactly as StickyActionBar does. Floating overlays (the playbook pill, the
    // Ask pill, the FAB) add that var to their bottom offset, so they lift above
    // the primary CTA instead of covering it. Measured, not guessed: this bar's
    // height changes with its content, and it is the one the session page mounts.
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
        data-sticky-bottom-layout={variant}
        className={cn(
          "fixed inset-x-0 transition-[bottom] duration-300 ease-[var(--ease-spring)]",
          variantShell[variant],
          className,
        )}
        style={{
          bottom: offset,
          paddingBottom: variantPadBottom[variant],
          zIndex: z,
          boxShadow: variant === "raw" ? undefined : "var(--action-bar-shadow)",
          ...style,
        }}
        {...rest}
      >
        {withFade && variant !== "raw" && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-8 h-8"
            style={{
              background:
                "linear-gradient(to top, color-mix(in oklab, var(--background) 85%, transparent), transparent)",
            }}
          />
        )}
        {withEdgeGlow && variant !== "raw" && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-px h-px"
            style={{
              background:
                "linear-gradient(90deg, transparent, color-mix(in oklab, var(--emerald-glow) 55%, transparent), transparent)",
            }}
          />
        )}
        <div
          className={cn(
            "mx-auto w-full max-w-screen-sm md:max-w-2xl lg:max-w-4xl xl:max-w-5xl",
            innerClassName,
          )}
        >
          {children}
        </div>
      </div>
    );
  },
);
StickyBottomLayout.displayName = "StickyBottomLayout";
