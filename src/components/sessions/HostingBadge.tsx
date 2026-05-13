/**
 * HostingBadge — small overlay chip used to mark sessions hosted by the
 * current user inside the Sessions list. Premium emerald glow with a subtle
 * gold hairline outline. Pure presentation; never intercepts clicks.
 */
import { Crown } from "lucide-react";
import { cn } from "@/lib/utils";

export function HostingBadge({ className }: { className?: string }) {
  return (
    <span
      aria-label="You are hosting this session"
      className={cn(
        "pointer-events-none inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] backdrop-blur-md",
        "border-[color:color-mix(in_oklab,var(--gold)_55%,transparent)]",
        "bg-emerald-core/20 text-emerald-glow",
        "shadow-[0_0_14px_-4px_var(--emerald-glow)]",
        className,
      )}
    >
      <Crown className="h-2.5 w-2.5 text-gold" aria-hidden="true" />
      Hosting
    </span>
  );
}
