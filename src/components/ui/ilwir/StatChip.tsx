/**
 * StatChip — compact reusable telemetry pill (overline label + value).
 */
import * as React from "react";
import { cn } from "@/lib/utils";

type Props = {
  label: string;
  value: React.ReactNode;
  tone?: "emerald" | "gold" | "neutral";
  className?: string;
};

export function StatChip({ label, value, tone = "neutral", className }: Props) {
  const toneCls =
    tone === "emerald"
      ? "border-[var(--border-active-emerald)] text-emerald-glow"
      : tone === "gold"
        ? "border-[var(--border-active-gold)] text-gold"
        : "border-border text-pearl";
  return (
    <div
      className={cn(
        "rounded-2xl border bg-[var(--surface-glass)] px-3 py-2 backdrop-blur-xl shadow-depth-1",
        toneCls,
        className,
      )}
    >
      <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-mist">{label}</p>
      <p className="font-display text-[15px] font-bold leading-tight">{value}</p>
    </div>
  );
}
