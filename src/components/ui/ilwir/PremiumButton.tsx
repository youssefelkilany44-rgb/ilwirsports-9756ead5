/**
 * ILWIR PremiumButton — unified CTA primitive.
 * Variants: primary (emerald), gold (breathing pulse), ghost, danger.
 * All variants share: spring tap, focus ring, height/radius scale.
 */
import * as React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";

const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 rounded-full font-display font-semibold tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60 disabled:opacity-50 disabled:pointer-events-none select-none",
  {
    variants: {
      variant: {
        primary:
          "bg-gradient-emerald text-primary-foreground glow-emerald-md hover:glow-emerald-lg premium-shine",
        gold:
          "bg-gradient-gold text-onyx glow-gold-md hover:glow-gold-lg premium-shine",
        ghost:
          "bg-[var(--surface-glass)] text-pearl hairline-soft hover:hairline-strong backdrop-blur-xl",
        outline:
          "border border-border bg-transparent text-pearl hover:border-emerald-core/40 hover:text-pearl",
        danger:
          "bg-destructive text-destructive-foreground shadow-depth-2 hover:opacity-90",
      },
      size: {
        sm: "h-9 px-4 text-[12px]",
        md: "h-11 px-5 text-[13px]",
        lg: "h-13 px-7 text-[15px]",
        xl: "h-16 px-8 text-base",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Props = Omit<HTMLMotionProps<"button">, "ref" | "children"> &
  VariantProps<typeof buttonVariants> & {
    loading?: boolean;
    children?: React.ReactNode;
  };

export const PremiumButton = React.forwardRef<HTMLButtonElement, Props>(
  ({ className, variant, size, loading, children, disabled, ...rest }, ref) => {
    return (
      <motion.button
        ref={ref}
        whileTap={tap}
        transition={transitions.spring}
        disabled={disabled || loading}
        className={cn(buttonVariants({ variant, size }), className)}
        {...rest}
      >
        <span className="relative z-10 inline-flex items-center gap-2">
          {loading && (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          )}
          {children}
        </span>
      </motion.button>
    );
  },
);
PremiumButton.displayName = "PremiumButton";
