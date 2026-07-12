import * as React from "react";
import { Activity, Users, Flame } from "lucide-react";
import { cn } from "@/lib/utils";

export type VenueSocial =
  | {
      session_count?: number | null;
      favorite_count?: number | null;
      recent_session_count?: number | null;
    }
  | null
  | undefined;

/**
 * Compact social-proof strip rendered beneath the venue line on session cards
 * and detail pages. Renders nothing when there is no real signal so empty
 * venues stay clean.
 */
export function VenueSocialProof({
  social,
  className,
  size = "sm",
}: {
  social: VenueSocial;
  className?: string;
  size?: "sm" | "md";
}) {
  if (!social) return null;
  const sessions = Number(social.session_count ?? 0);
  const players = Number(social.favorite_count ?? 0);
  const week = Number(social.recent_session_count ?? 0);
  if (sessions <= 0 && players <= 0 && week <= 0) return null;

  const text = size === "md" ? "text-[11px]" : "text-[10px]";
  const icon = size === "md" ? "h-3 w-3" : "h-2.5 w-2.5";

  return (
    <span
      className={cn(
        "inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-mist",
        text,
        className,
      )}
      aria-label="Venue social proof"
    >
      {sessions > 0 && (
        <span className="inline-flex items-center gap-1">
          <Activity className={cn(icon, "text-emerald-core")} />
          {sessions} session{sessions === 1 ? "" : "s"}
        </span>
      )}
      {players > 0 && (
        <span className="inline-flex items-center gap-1">
          <Users className={cn(icon, "text-emerald-core")} />
          {players} player{players === 1 ? "" : "s"}
        </span>
      )}
      {week > 0 && (
        <span className="inline-flex items-center gap-1">
          <Flame className={cn(icon, "text-gold")} />
          {week} this week
        </span>
      )}
    </span>
  );
}
