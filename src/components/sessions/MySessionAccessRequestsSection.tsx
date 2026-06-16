import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { Inbox, Clock, Check, X, Ban } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { useAuth } from "@/lib/auth";
import { listMyAccessRequests } from "@/lib/sessions.functions";
import { AccessTimeline } from "@/components/sessions/AccessTimeline";

type Row = {
  id: string;
  session_id: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  message: string | null;
  created_at: string;
  decided_at?: string | null;
  sessions?: {
    title?: string | null;
    start_at?: string | null;
    host_id?: string | null;
  } | null;
};

function formatRelative(iso: string) {
  const t = new Date(iso).getTime();
  const diff = Date.now() - t;
  const m = Math.round(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

const STATUS_META = {
  pending: { label: "Pending", Icon: Clock, cls: "bg-gold/15 text-gold" },
  approved: {
    label: "Approved",
    Icon: Check,
    cls: "bg-emerald-core/15 text-emerald-glow",
  },
  rejected: {
    label: "Declined",
    Icon: X,
    cls: "bg-destructive/15 text-destructive",
  },
  cancelled: { label: "Withdrawn", Icon: Ban, cls: "bg-muted text-mist" },
} as const;

export function MySessionAccessRequestsSection({
  currentSessionId,
}: {
  currentSessionId?: string;
}) {
  const listFn = useServerFn(listMyAccessRequests);
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["my-access-requests"],
    queryFn: async () => {
      try {
        const result = await listFn({ data: { limit: 50 } });
        return Array.isArray(result) ? result : [];
      } catch {
        return [];
      }
    },
  });
  const rows = (Array.isArray(data) ? data : []) as Row[];

  // Realtime: when the host approves or rejects one of *my* requests, surface
  // a toast + refresh the list so my status updates instantly without a manual
  // refresh. Filtered server-side to my user_id to keep the channel cheap.
  const lastSeenRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`my-access-requests:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "session_access_requests",
          filter: `user_id=eq.${user.id}`,
        },
        (payload: any) => {
          const next = payload?.new;
          if (!next?.id) return;
          const prevSeen = lastSeenRef.current.get(next.id);
          if (prevSeen === next.status) return;
          lastSeenRef.current.set(next.id, next.status);
          if (next.status === "approved") {
            toast.success("Access approved", {
              description: "Tap to open the session.",
              action: {
                label: "Open",
                onClick: () => {
                  if (typeof window !== "undefined") {
                    window.location.assign(`/sessions/${next.session_id}`);
                  }
                },
              },
              cancel: {
                label: "View requests",
                onClick: () => {
                  if (typeof window !== "undefined") {
                    window.location.assign("/notifications#accessRequests");
                  }
                },
              },
            });
          } else if (next.status === "rejected") {
            toast.error("Access declined", {
              description: "The host declined your request.",
              action: {
                label: "View requests",
                onClick: () => {
                  if (typeof window !== "undefined") {
                    window.location.assign("/notifications#accessRequests");
                  }
                },
              },
            });
          }
          qc.invalidateQueries({ queryKey: ["my-access-requests"] });
          qc.invalidateQueries({
            queryKey: ["my-access-request", next.session_id, user.id],
          });
        },
      );
    safeSubscribe(ch);

    // Also listen for moderation flips on session_participants. The host's
    // Block / Remove action flips moderation_status, which immediately revokes
    // QR + chat. Surface a toast so the player knows their access changed
    // without waiting for them to re-open the app.
    const modCh = supabase
      .channel(`my-moderation:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "session_participants",
          filter: `user_id=eq.${user.id}`,
        },
        (payload: any) => {
          const next = payload?.new;
          const prev = payload?.old;
          if (!next?.session_id) return;
          if (prev?.moderation_status === next.moderation_status) return;
          if (next.moderation_status === "blocked") {
            toast.error("Access revoked", {
              description: "The host has blocked you from this session.",
            });
          } else if (next.moderation_status === "removed") {
            toast("Removed from session", {
              description: "You can request access again if you'd like.",
            });
          } else if (
            next.moderation_status === "active" &&
            (prev?.moderation_status === "blocked" || prev?.moderation_status === "removed")
          ) {
            toast.success("Access restored", {
              description: "Your QR pass and chat are active again.",
            });
          }
          qc.invalidateQueries({ queryKey: ["my-access-requests"] });
          qc.invalidateQueries({
            queryKey: ["session-unlocked", next.session_id, user.id],
          });
        },
      );
    safeSubscribe(modCh);

    // Listen for venue payment confirmations: when a host approves my
    // pay-at-venue payment, surface a celebratory toast so I see chat + QR
    // unlock without needing to refresh.
    const payCh = supabase
      .channel(`my-payments:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "participant_payments",
          filter: `user_id=eq.${user.id}`,
        },
        (payload: any) => {
          const next = payload?.new;
          const prev = payload?.old;
          if (!next?.session_id) return;
          if (prev?.status === next.status) return;
          if (next.status === "approved" && next.method === "venue") {
            toast.success("Venue payment confirmed", {
              description: "Your QR Attendance Pass is unlocked.",
              action: {
                label: "Open",
                onClick: () => {
                  if (typeof window !== "undefined") {
                    window.location.assign(`/sessions/${next.session_id}`);
                  }
                },
              },
            });
          } else if (next.status === "rejected" && prev?.status !== "rejected") {
            toast.error("Payment not accepted", {
              description: next.rejection_reason ?? "Contact the host for details.",
            });
          }
          qc.invalidateQueries({ queryKey: ["my-access-requests"] });
          qc.invalidateQueries({
            queryKey: ["session-unlocked", next.session_id, user.id],
          });
        },
      );
    safeSubscribe(payCh);

    return () => {
      safeRemoveChannel(ch);
      safeRemoveChannel(modCh);
      safeRemoveChannel(payCh);
    };
  }, [user?.id, qc]);

  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.location.hash === "#accessRequests" &&
      sectionRef.current
    ) {
      setTimeout(() => {
        sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    }
  }, []);

  if (rows.length === 0) return null;

  return (
    <section
      ref={sectionRef}
      id="accessRequests"
      className="mt-6 px-5"
      data-testid="my-access-requests-section"
    >
      <div className="mb-3 flex items-center gap-2">
        <Inbox className="h-3.5 w-3.5 text-emerald-glow" />
        <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          My access requests
        </h3>
      </div>
      <AccessRequestsVirtualList rows={rows} currentSessionId={currentSessionId} />
    </section>
  );
}

/**
 * Window-virtualized access-requests list. Only the rows in view (plus a
 * small overscan) render — keeps scrolling smooth on slower devices when
 * the user has many historical requests.
 */
function AccessRequestsVirtualList({
  rows,
  currentSessionId,
}: {
  rows: Row[];
  currentSessionId?: string;
}) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => 110, // px — typical access-request row incl. spacing
    overscan: 4,
    scrollMargin: parentRef.current?.offsetTop ?? 0,
    measureElement: (el) => el.getBoundingClientRect().height,
  });

  const items = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const scrollMargin = virtualizer.options.scrollMargin;

  return (
    <div
      ref={parentRef}
      className="relative"
      style={{ height: totalSize }}
      data-access-requests-virtual-list
      aria-label={`${rows.length} access requests`}
    >
      {items.map((vi) => {
        const r = rows[vi.index];
        if (!r) return null;
        const meta = STATUS_META[r.status];
        const Icon = meta.Icon;
        const isCurrent = r.session_id === currentSessionId;
        return (
          <div
            key={r.id}
            data-index={vi.index}
            ref={virtualizer.measureElement}
            className="absolute inset-x-0 pb-2"
            style={{
              transform: `translateY(${vi.start - scrollMargin}px)`,
              contentVisibility: "auto",
              containIntrinsicSize: "110px",
            }}
          >
            <div className="rounded-2xl border border-border bg-card px-3 py-2.5">
              <div className="flex items-start gap-3">
                <div
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${meta.cls}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Link
                      to="/sessions/$sessionId"
                      params={{ sessionId: r.session_id }}
                      className="truncate text-sm font-semibold text-pearl hover:text-emerald-glow"
                    >
                      {r.sessions?.title ?? "Session"}
                    </Link>
                    {isCurrent && (
                      <span className="rounded-full bg-emerald-core/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                        This one
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-mist">
                    <Clock className="h-3 w-3" />
                    <span>requested {formatRelative(r.created_at)}</span>
                    {r.decided_at && (
                      <span>· decided {formatRelative(r.decided_at)}</span>
                    )}
                  </div>
                  <AccessTimeline status={r.status as any} className="mt-2" />
                  {r.message && (
                    <p className="mt-1.5 truncate rounded-lg bg-background/60 px-2 py-1 text-[11px] italic text-pearl/90">
                      “{r.message}”
                    </p>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] ${meta.cls}`}
                >
                  {meta.label}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
