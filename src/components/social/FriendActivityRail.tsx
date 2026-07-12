/**
 * FriendActivityRail — recent activity from the viewer's friends.
 * Surfaces "X joined a session" and "X & Y became friends" on the home tab.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Activity, CalendarClock, Users, MapPin } from "lucide-react";
import { getFriendActivity, type ActivityItem } from "@/lib/social-extras.functions";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { useOpenPlayer } from "@/components/identity/PlayerIdentityProvider";
import { useAuth } from "@/lib/auth";

function relTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return `${d}d`;
}

export function FriendActivityRail() {
  const fetchFn = useServerFn(getFriendActivity);
  const openPlayer = useOpenPlayer();
  const { user } = useAuth();

  const { data } = useQuery<ActivityItem[]>({
    queryKey: ["friend-activity-feed", user?.id ?? null],
    queryFn: async () => {
      const res = await fetchFn({ data: { limit: 10 } });
      return Array.isArray(res) ? res : [];
    },
    enabled: !!user,
    staleTime: 60_000,
    retry: false,
  });

  const items = Array.isArray(data) ? data : [];
  if (items.length === 0) return null;

  return (
    <section aria-label="Friend activity" className="mt-6">
      <header className="flex items-center gap-2 px-5 pb-3">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-core/15">
          <Activity className="h-3.5 w-3.5 text-emerald-glow" />
        </span>
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
          From your crew
        </p>
      </header>
      <ul className="space-y-2 px-5">
        {items.map((it) => (
          <li
            key={it.id}
            className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-elegant"
          >
            <PlayerChip
              slot="avatar"
              size="md"
              userId={it.actor.user_id}
              avatarUrl={it.actor.avatar_url}
              displayName={it.actor.display_name}
              tier={it.actor.display_tier}
            />
            <div className="min-w-0 flex-1">
              {it.kind === "session_join" && it.session ? (
                <>
                  <p className="truncate text-[13px] text-pearl">
                    <button
                      type="button"
                      onClick={() => openPlayer(it.actor.user_id)}
                      className="hover:underline"
                    >
                      <PlayerChip
                        slot="name"
                        size="sm"
                        userId={it.actor.user_id}
                        displayName={it.actor.display_name ?? "A friend"}
                        tier={it.actor.display_tier}
                        noOpen
                      />
                    </button>
                    <span className="text-mist"> joined </span>
                    <Link
                      to="/sessions/$sessionId"
                      params={{ sessionId: it.session.id }}
                      className="font-semibold text-emerald-glow hover:underline"
                    >
                      {it.session.title}
                    </Link>
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-mist">
                    <CalendarClock className="h-3 w-3 shrink-0" />
                    {new Date(it.session.start_at).toLocaleDateString([], {
                      weekday: "short",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                    {it.session.venue_name && (
                      <>
                        <span>·</span>
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="truncate">{it.session.venue_name}</span>
                      </>
                    )}
                  </p>
                </>
              ) : it.kind === "new_friend" && it.other ? (
                <>
                  <p className="truncate text-[13px] text-pearl">
                    <button
                      type="button"
                      onClick={() => openPlayer(it.actor.user_id)}
                      className="hover:underline"
                    >
                      <PlayerChip
                        slot="name"
                        size="sm"
                        userId={it.actor.user_id}
                        displayName={it.actor.display_name ?? "A friend"}
                        tier={it.actor.display_tier}
                        noOpen
                      />
                    </button>
                    <span className="text-mist"> connected with </span>
                    <button
                      type="button"
                      onClick={() => it.other && openPlayer(it.other.user_id)}
                      className="hover:underline"
                    >
                      <PlayerChip
                        slot="name"
                        size="sm"
                        userId={it.other.user_id}
                        displayName={it.other.display_name ?? "another player"}
                        tier={it.other.display_tier}
                        noOpen
                        className="[&_*]:text-gold"
                      />
                    </button>
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-mist">
                    <Users className="h-3 w-3" /> New connection
                  </p>
                </>
              ) : null}
            </div>
            <span className="shrink-0 text-[10px] uppercase tracking-[0.18em] text-mist">
              {relTime(it.at)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
