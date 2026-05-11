/**
 * ILWIR PremiumCard — unified surface primitive.
 * Tone controls accent border + glow on hover/active. Pressable adds tap spring.
 */
import * as React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";

const cardVariants = cva(
  "relative overflow-hidden rounded-[var(--radius-card)] bg-card text-card-foreground shadow-depth-1 hairline-soft transition-[box-shadow,border-color,transform] duration-[var(--dur-base)] ease-[var(--ease-spring)]",
  {
    variants: {
      tone: {
        neutral: "hover:hairline-strong hover:shadow-depth-2",
        emerald:
          "hover:border-[var(--border-active-emerald)] hover:glow-emerald-sm",
        gold: "hover:border-[var(--border-active-gold)] hover:glow-gold-sm",
        accent:
          "hover:[border-color:color-mix(in_oklab,var(--tab-accent)_55%,transparent)]",
      },
      pad: {
        none: "p-0",
        sm: "p-4",
        md: "p-5",
        lg: "p-6",
      },
      interactive: {
        true: "cursor-pointer",
        false: "",
      },
    },
    defaultVariants: { tone: "neutral", pad: "md", interactive: false },
  },
);

type Props = Omit<HTMLMotionProps<"div">, "ref"> &
  VariantProps<typeof cardVariants>;

export const PremiumCard = React.forwardRef<HTMLDivElement, Props>(
  ({ className, tone, pad, interactive, ...rest }, ref) => {
    return (
      <motion.div
        ref={ref}
        whileTap={interactive ? tap : undefined}
        transition={transitions.spring}
        className={cn(cardVariants({ tone, pad, interactive }), className)}
        {...rest}
      />
    );
  },
);
PremiumCard.displayName = "PremiumCard";
