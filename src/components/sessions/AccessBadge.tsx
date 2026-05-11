import { Globe2, Lock } from "lucide-react";

/**
 * Access badge — shows whether a session is joinable by anyone (Everyone)
 * or restricted to invited / club members (Private). This is the access
 * control surface, distinct from the more granular PrivacyBadge.
 */
export function AccessBadge({
  visibility,
  size = "sm",
}: {
  visibility?: string | null;
  size?: "xs" | "sm";
}) {
  const isOpen = (visibility ?? "public") === "public";
  const Icon = isOpen ? Globe2 : Lock;
  const label = isOpen ? "Everyone" : "Private";
  const cls = isOpen
    ? "border-emerald-core/30 bg-emerald-core/10 text-emerald-glow"
    : "border-rose-400/30 bg-rose-400/10 text-rose-300";
  const sz =
    size === "xs"
      ? "px-2 py-0.5 text-[10px]"
      : "px-2.5 py-1 text-[10px]";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border ${sz} font-bold uppercase tracking-[0.22em] ${cls}`}
    >
      <Icon className={size === "xs" ? "h-2.5 w-2.5" : "h-3 w-3"} /> {label}
    </span>
  );
}
