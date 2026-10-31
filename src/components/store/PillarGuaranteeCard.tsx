import * as React from "react";
import { ShieldCheck } from "lucide-react";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { cn } from "@/lib/utils";

export interface PillarGuaranteeCardProps {
  approved?: boolean;
  className?: string;
}

export function PillarGuaranteeCard({
  approved = false,
  className,
}: PillarGuaranteeCardProps) {
  const motionPref = useMotionPreference();
  const isReduced = typeof motionPref === "boolean" ? motionPref : Boolean(motionPref?.reduced);

  if (!approved) return null;

  return (
    <div
      data-testid="pillar-guarantee-card"
      className={cn(
        "relative overflow-hidden rounded-xl border border-amber-500/30 bg-[#0B0E14] p-4 shadow-[0_8px_24px_rgba(0,0,0,0.35)]",
        className,
      )}
    >
      {!isReduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -translate-x-full animate-[sheen_900ms_cubic-bezier(0.2,0.8,0.2,1)_1] bg-gradient-to-r from-transparent via-amber-500/10 to-transparent"
        />
      )}
      <div className="flex items-start gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
          <ShieldCheck className="size-4" />
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
              The 5 Pillars Guarantee
            </span>
          </div>
          <p className="text-xs font-medium leading-relaxed text-[#F5F7FA]">
            100% Halal Manufacturing · Tested by High-Performance Athletes · Deen First
          </p>
          <p className="text-[11px] text-[#9AA4B2]">
            Iman · Leadership · Workrate · Ikhlas · Respect
          </p>
        </div>
      </div>
    </div>
  );
}
