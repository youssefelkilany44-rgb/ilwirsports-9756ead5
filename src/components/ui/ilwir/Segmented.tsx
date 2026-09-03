/**
 * Segmented — sliding pill control with shared layoutId for an animated indicator.
 * Used for tab filters, sport pickers, view toggles, etc.
 */
import * as React from "react";
import { motion, LayoutGroup } from "framer-motion";
import { cn } from "@/lib/utils";
import { transitions } from "@/lib/motion";

type Item<V extends string> = { value: V; label: React.ReactNode };

type Props<V extends string> = {
  items: Item<V>[];
  value: V;
  onChange: (v: V) => void;
  className?: string;
  size?: "sm" | "md";
  groupId?: string;
};

export function Segmented<V extends string>({
  items,
  value,
  onChange,
  className,
  size = "md",
  groupId,
}: Props<V>) {
  const id = React.useId();
  const layoutId = `seg-${groupId ?? id}`;
  const heightCls = size === "sm" ? "min-h-[40px] h-10" : "min-h-[44px] h-11";
  return (
    <LayoutGroup id={layoutId}>
      <div
        role="tablist"
        className={cn(
          "relative inline-flex w-full items-center rounded-full bg-[var(--surface-glass)] p-1 hairline-soft backdrop-blur-xl",
          heightCls,
          className,
        )}
      >
        {items.map((it) => {
          const active = it.value === value;
          return (
            <button
              key={it.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(it.value)}
              className={cn(
                "relative z-10 flex-1 h-full min-h-[40px] flex items-center justify-center rounded-full px-3 text-[12px] font-semibold uppercase tracking-[0.16em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                active ? "text-onyx" : "text-mist hover:text-pearl",
              )}
            >
              {active && (
                <motion.span
                  layoutId={layoutId}
                  transition={transitions.springSoft}
                  className="absolute inset-0 -z-10 rounded-full bg-gradient-to-r from-[var(--tab-accent)] to-[var(--tab-accent-glow)] glow-emerald-sm"
                />
              )}
              <span className="relative">{it.label}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
