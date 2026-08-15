/**
 * HostingBadge — small overlay chip used to mark sessions hosted by the
 * current user inside the Sessions list. Premium emerald glow with a subtle
 * gold hairline outline. Pure presentation; never intercepts clicks.
 */
import { Crown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export function HostingBadge({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <span
      aria-label={t("sessions.hosting.aria")}
      className={cn(
        "pointer-events-none inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em]",
        "border-[color:color-mix(in_oklab,var(--gold)_75%,transparent)]",
        "bg-transparent text-emerald-glow",
        "[text-shadow:0_1px_2px_color-mix(in_oklab,var(--obsidian)_70%,transparent)]",
        "shadow-[0_0_8px_-2px_color-mix(in_oklab,var(--emerald-glow)_60%,transparent)]",
        className,
      )}
    >
      <Crown className="h-2.5 w-2.5 text-gold" aria-hidden="true" />
      {t("sessions.hosting.label")}
    </span>
  );
}
