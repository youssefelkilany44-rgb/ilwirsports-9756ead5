import { Link } from "@tanstack/react-router";
import { Calendar, MapPin, Users, ArrowRight } from "lucide-react";
import { SectionStateView } from "./SectionStateView";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";
import { emptyAction } from "@/lib/club-sections";
import type { Authority } from "@/lib/club-authority";

export interface SessionItem {
  id: string;
  title: string;
  start_at: string;
  venue_name?: string | null;
  capacity?: number | null;
}

export interface NextSessionProps {
  sessions: SessionItem[];
  state: SectionState;
  reason?: UnavailableReason;
  authority: Authority;
  clubId: string;
  onRetry?: () => void;
}

/**
 * FR-008, FR-009 — Next Session Component.
 * Shows upcoming sessions with date, venue, capacity, and join link.
 * Handles Contract C2 section states.
 */
export function NextSession({
  sessions,
  state,
  reason,
  authority,
  clubId,
  onRetry,
}: NextSessionProps) {
  const nextSession = sessions[0];
  const action = emptyAction("sessions", authority, clubId);

  return (
    <SectionStateView
      title="Upcoming sessions"
      state={state}
      reason={reason}
      emptyTitle="No upcoming sessions"
      emptyDescription="Sessions organized by this club will appear here."
      emptyIcon={Calendar}
      emptyAction={action}
      onRetry={onRetry}
    >
      <div className="space-y-2">
        {sessions.map((s) => (
          <Link
            key={s.id}
            to="/sessions/$sessionId"
            params={{ sessionId: s.id }}
            className="group block rounded-2xl border border-border bg-card p-4 hover:border-gold/30 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-display text-sm font-bold text-pearl group-hover:text-gold transition-colors truncate">
                  {s.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-mist">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3 text-emerald-glow" />
                    {new Date(s.start_at).toLocaleString(undefined, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3 text-gold/80" />
                    {s.venue_name ?? "TBD"}
                  </span>
                  {s.capacity ? (
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3 text-mist/60" />
                      {s.capacity} spots
                    </span>
                  ) : null}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-pearl/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-pearl/80 group-hover:bg-gold/15 group-hover:text-gold transition-colors">
                View
                <ArrowRight className="h-3 w-3" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </SectionStateView>
  );
}
