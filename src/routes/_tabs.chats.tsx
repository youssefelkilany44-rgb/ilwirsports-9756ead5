import { createFileRoute, Link } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  UserPlus2,
  Mail,
  MessageCircle,
  Lock,
  Ban,
  CalendarClock,
  Radio,
  Users,
  MapPin,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { currentUserId } from "@/lib/current-user";
import { getClientUserId } from "@/lib/require-auth-client";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useDebounce } from "@/hooks/use-debounce";
import { searchChatsUniverse, type ChatSearchResults } from "@/lib/chats-search.functions";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { TierName } from "@/components/identity/TierName";

import { MutualContextChip } from "@/components/identity/MutualContextChip";
import { useOpenPlayer } from "@/components/identity/PlayerIdentityProvider";
import { PeopleYouMightKnowRail } from "@/components/social/PeopleYouMightKnowRail";
import { FriendRequestsCard } from "@/components/social/FriendRequestsCard";
import { listIncomingFriendRequests } from "@/lib/social-extras.functions";
import { MembershipInlineBanner } from "@/components/membership/MembershipEntry";
import { SupportPinnedRows } from "@/components/support/SupportPinnedRow";
import { ErrorState } from "@/components/ui/empty-state";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";
import { qualifiesAsMyClub } from "@/lib/club-directory";
import {
  chatSegmentOf,
  filterBySegment,
  isArchivedRow,
  presenceState,
  segmentCounts,
  showsLifecycle,
  visibleSegments,
  type ChatSegment,
} from "@/lib/chat-inbox";
import {
  groupSessionDmThreads,
  previewFor,
  threadKey,
  unreadCount,
  type SessionDmMessageRow,
} from "@/lib/session-dm-inbox";
import { formatDmTimestamp } from "@/lib/dm-format";

export const Route = createFileRoute("/_tabs/chats")({
  component: () => (
    <FeatureGate feature="chats">
      <ChatsPage />
    </FeatureGate>
  ),
});

type TopTab = "chats" | "requests";

type ChatRow = {
  id: string;
  kind: "session" | "club" | "direct" | "session_dm";
  refId: string;
  title: string;
  preview: string;
  avatar?: string | null;
  badge?: "session" | "club";
  unread?: number;
  ts?: string | null;
  isGroup?: boolean;
  isHost?: boolean;
  lifecycle?: "active" | "upcoming" | "ended" | "cancelled" | "locked" | "blocked";
  readOnly?: boolean;
  /** For direct messages: the other user's handle/username slug or fallback id used in /u/$handle, and userId for /dm/$userId */
  otherUserId?: string;
  /** For direct messages: the other user's display tier for ring + name styling. */
  otherTier?: string | null;
  /** For direct messages: whether the other user has the ILWIR blue tick. */
  otherVerified?: boolean;
  /** user_presence.last_seen_at for the other party — real presence, or nothing. */
  otherLastSeenAt?: string | null;
  sortTs?: number;
  previewKey?: string;
  previewParams?: Record<string, string | number>;
  /** Epoch ms of an upcoming session's kickoff, for the match-day countdown pill. */
  startAtMs?: number | null;
  /** session_dm only: the session the private host thread belongs to. */
  sessionId?: string;
  /** session_dm only: the participant side of the thread (its stable key). */
  participantUserId?: string;
  /** session_dm only: session title, shown as the chip that gives the thread context. */
  contextTitle?: string;
};

function ChatsPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<TopTab>("chats");
  // Segments answer "is this a match or a person?". The eight pills this
  // replaced answered "what state is it in?" — and rendered their raw i18n
  // keys, because chats.filter.* was never added to any dictionary.
  const [segment, setSegment] = useState<ChatSegment>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [q, setQ] = useState("");
  // The new-message button focuses this input: universal search IS the
  // compose entry (results → player sheet → Message → /dm/$userId). No
  // second messaging architecture.
  const searchInputRef = useRef<HTMLInputElement>(null);
  const focusSearch = () => searchInputRef.current?.focus();

  const qc = useQueryClient();
  const listRequestsFn = useServerFn(listIncomingFriendRequests);
  const { data: requestsList } = useQuery({
    queryKey: ["friend-requests-incoming"],
    queryFn: () => listRequestsFn(),
    staleTime: 30_000,
  });
  const requestCount = requestsList?.length ?? 0;
  const {
    data: rows = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<ChatRow[]>({
    queryKey: ["chats-overview"],
    queryFn: fetchChats,
    staleTime: 15_000,
    refetchOnMount: "always",
  });

  // Realtime: re-fetch the list whenever a DM message arrives or a read marker changes,
  // and on session chat messages so unread counts and last-activity sort stay live.
  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    (async () => {
      const uid = await currentUserId();
      if (!uid || cancelled) return;
      const invalidate = () => qc.invalidateQueries({ queryKey: ["chats-overview"] });
      cleanup = createSafeChannel(`chats-overview-${uid}`, (ch) =>
        ch
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "dm_messages" },
            invalidate,
          )
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "dm_messages" },
            invalidate,
          )
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "dm_threads" },
            invalidate,
          )
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "dm_threads" },
            invalidate,
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "dm_reads", filter: `user_id=eq.${uid}` },
            invalidate,
          )
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "session_dm_messages" },
            invalidate,
          )
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "session_dm_messages" },
            invalidate,
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "session_dm_reads",
              filter: `reader_user_id=eq.${uid}`,
            },
            invalidate,
          )
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "session_chat_messages" },
            invalidate,
          )
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "session_chat_messages" },
            invalidate,
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "session_chat_reads",
              filter: `user_id=eq.${uid}`,
            },
            invalidate,
          )
          // Lock / unlock / end / cancellation flips the lifecycle chip and
          // can move a row between the active / history filters — refresh.
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "sessions" },
            invalidate,
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "friendships",
              filter: `addressee_id=eq.${uid}`,
            },
            () => qc.invalidateQueries({ queryKey: ["friend-requests-incoming"] }),
          ),
      );
      if (cancelled) {
        try {
          cleanup?.();
        } catch {}
        cleanup = null;
      }
    })();
    return () => {
      cancelled = true;
      try {
        cleanup?.();
      } catch {}
    };
  }, [qc]);

  const debouncedQ = useDebounce(q.trim(), 250);
  const searchActive = debouncedQ.length >= 2 && tab === "chats";
  const runSearch = useServerFn(searchChatsUniverse);
  const { data: searchResults, isFetching: searchLoading } = useQuery<ChatSearchResults>({
    queryKey: ["chats-universal-search", debouncedQ],
    queryFn: () => runSearch({ data: { q: debouncedQ } }),
    enabled: searchActive,
    staleTime: 30_000,
  });

  // Archived is a shelf, not a segment: an ended session and a blocked person
  // are both "done with", and mixing them into the live list is what made the
  // inbox feel like a pile.
  const live = useMemo(
    () => rows.filter((r) => isArchivedRow(r) === showArchived),
    [rows, showArchived],
  );
  const counts = useMemo(() => segmentCounts(live), [live]);
  const segments = useMemo(() => visibleSegments(counts), [counts]);

  // If the last thread of a segment leaves, don't strand the user on a tab
  // that is no longer in the bar.
  useEffect(() => {
    if (!segments.includes(segment)) setSegment("all");
  }, [segments, segment]);

  const filtered = useMemo(() => {
    let r = filterBySegment(live, segment);
    if (q.trim()) {
      const n = q.toLowerCase();
      r = r.filter((x) => x.title.toLowerCase().includes(n) || x.preview.toLowerCase().includes(n));
    }
    return r;
  }, [live, segment, q]);

  return (
    <div data-tab-accent="chats" className="relative min-h-[100svh] pb-28 bg-transparent">
      <header className="px-4 pt-5">
        {/* Segmented Chats / Requests */}
        <div className="flex rounded-full bg-white/[0.04] border border-white/10 p-1">
          {(["chats", "requests"] as TopTab[]).map((tabName) => {
            const active = tab === tabName;
            return (
              <button
                key={tabName}
                onClick={() => setTab(tabName)}
                className={cn(
                  "tap-44 relative flex-1 h-10 rounded-full text-sm font-semibold capitalize transition-colors",
                  active
                    ? "bg-gradient-to-r from-[var(--emerald-core)] to-[var(--emerald-glow)] text-onyx glow-emerald-sm"
                    : "text-mist",
                )}
              >
                {tabName === "chats" ? t("chats.tab.chats") : t("chats.tab.requests")}
                {tabName === "requests" && requestCount > 0 && (
                  <span
                    aria-label={t("chats.requests.pending", { count: requestCount })}
                    className={cn(
                      "ms-2 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold leading-4",
                      active
                        ? "bg-onyx/80 text-emerald-glow"
                        : "bg-emerald-glow/20 text-emerald-glow",
                    )}
                  >
                    {requestCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Search row */}
        <div className="mt-4 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 h-4 w-4 text-mist" />
            <Input
              ref={searchInputRef}
              id="chats-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("chats.search.placeholder")}
              aria-label={t("chats.search.placeholder")}
              className="h-12 rounded-2xl bg-white/[0.04] border-white/10 ps-11 text-pearl placeholder:text-mist focus-visible:ring-2 focus-visible:ring-[var(--emerald-glow)]/40"
            />
          </div>
          <button
            type="button"
            onClick={focusSearch}
            data-testid="new-message-btn"
            aria-label={t("chats.action.newMessage")}
            title={t("chats.action.newMessage")}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[var(--emerald-core)] to-[var(--emerald-glow)] text-onyx glow-emerald-sm transition active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--emerald-glow)]"
          >
            <UserPlus2 className="h-5 w-5" />
          </button>
        </div>

        {tab === "chats" && (
          <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {segments.map((f) => {
              const active = segment === f;
              return (
                <button
                  key={f}
                  onClick={() => setSegment(f)}
                  aria-pressed={active}
                  className={cn(
                    "tap-44 shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--emerald-glow)]",
                    active
                      ? "border-[var(--emerald-glow)]/50 bg-[var(--emerald-core)]/15 font-semibold text-[var(--emerald-glow)]"
                      : "border-white/10 text-mist hover:text-pearl",
                  )}
                >
                  {t(`chats.segment.${f}`)}
                  {counts[f] > 0 && (
                    <span
                      className={cn(
                        "tabular-nums text-[11px]",
                        active ? "text-[var(--emerald-glow)]/70" : "text-mist",
                      )}
                    >
                      {counts[f]}
                    </span>
                  )}
                </button>
              );
            })}
            {/* Archived is a shelf you step onto, not a ninth way to slice the list. */}
            <button
              onClick={() => setShowArchived((v) => !v)}
              aria-pressed={showArchived}
              className={cn(
                "tap-44 ms-auto shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold)]",
                showArchived
                  ? "border-[var(--gold)]/50 bg-[var(--gold)]/10 font-semibold text-[var(--gold)]"
                  : "border-white/10 text-mist hover:text-pearl",
              )}
            >
              <Lock className="h-3 w-3" aria-hidden />
              {t("chats.segment.archived")}
            </button>
          </div>
        )}
        <MembershipInlineBanner
          className="mt-4"
          eyebrow={t("chats.membership.eyebrow")}
          title={t("chats.membership.title")}
          subtitle={t("chats.membership.subtitle")}
        />
      </header>

      <main className="mt-4">
        {tab === "requests" ? (
          requestCount > 0 ? (
            <div className="max-w-[calc(100%-4.75rem)] sm:max-w-full">
              <FriendRequestsCard />
            </div>
          ) : (
            <RequestsEmpty />
          )
        ) : (
          <>
            {!searchActive && <SupportPinnedRows />}
            {!searchActive && <PeopleYouMightKnowRail />}
            {searchActive ? (
              <UniversalSearchResults
                q={debouncedQ}
                loading={searchLoading}
                results={searchResults}
              />
            ) : null}
            {isLoading ? (
              <Skeletons />
            ) : isError ? (
              <ErrorState
                title={t("chats.error.title")}
                description={t("chats.error.description")}
                action={
                  <button
                    onClick={() => refetch()}
                    className="rounded-full border border-border bg-card px-4 py-1.5 text-xs text-pearl"
                  >
                    {t("chats.action.retry")}
                  </button>
                }
              />
            ) : filtered.length === 0 && !searchActive ? (
              <ChatsEmpty segment={segment} />
            ) : filtered.length === 0 ? null : (
              <ul
                className="divide-y divide-white/5 max-w-[calc(100%-4.75rem)] sm:max-w-full"
                data-testid="chats-card-list"
              >
                {filtered.map((row) => (
                  <li key={row.id}>
                    {row.kind === "session" ? (
                      <Link
                        to="/sessions/$sessionId/chat"
                        params={{ sessionId: row.refId }}
                        className="flex items-center gap-3 px-4 py-3 active:bg-white/[0.03]"
                      >
                        <ChatRowBody row={row} />
                      </Link>
                    ) : row.kind === "club" ? (
                      <Link
                        to="/clubs/$clubId/chat"
                        params={{ clubId: row.refId }}
                        className="flex items-center gap-3 px-4 py-3 active:bg-white/[0.03]"
                      >
                        <ChatRowBody row={row} />
                      </Link>
                    ) : row.kind === "direct" && row.otherUserId ? (
                      <Link
                        to="/dm/$userId"
                        params={{ userId: row.otherUserId }}
                        state={{ from: "/chats" } as never}
                        className="flex items-center gap-3 px-4 py-3 active:bg-white/[0.03]"
                      >
                        <ChatRowBody row={row} />
                      </Link>
                    ) : row.kind === "session_dm" && row.sessionId && row.participantUserId ? (
                      <Link
                        to="/sessions/$sessionId/dm/$participantUserId"
                        params={{
                          sessionId: row.sessionId,
                          participantUserId: row.participantUserId,
                        }}
                        state={{ from: "/chats" } as never}
                        className="flex items-center gap-3 px-4 py-3 active:bg-white/[0.03]"
                      >
                        <ChatRowBody row={row} />
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function Skeletons() {
  return (
    <ul className="divide-y divide-white/5">
      {Array.from({ length: 6 }).map((_, i) => (
        <li key={i} className="flex items-center gap-3 px-4 py-3">
          <div className="h-12 w-12 rounded-full bg-white/[0.05] animate-pulse" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/3 rounded bg-white/[0.05] animate-pulse" />
            <div className="h-3 w-2/3 rounded bg-white/[0.04] animate-pulse" />
          </div>
        </li>
      ))}
    </ul>
  );
}

const ChatRowBody = memo(function ChatRowBody({ row }: { row: ChatRow }) {
  const { t } = useI18n();
  const lc = row.lifecycle ?? "active";
  const archived = lc === "ended" || lc === "cancelled" || lc === "locked" || lc === "blocked";
  // Host↔player threads are person-to-person too — they get the same tier ring
  // and name treatment as a plain DM rather than a generic group avatar.
  const isDm = (row.kind === "direct" || row.kind === "session_dm") && !!row.otherUserId;
  // Real presence from user_presence, the same signal the admin console calls
  // "Online now". Absent when we do not know — never a decorative badge.
  const presence = isDm && !archived ? presenceState(row.otherLastSeenAt) : null;
  return (
    <>
      {isDm ? (
        <div className={cn(archived && "opacity-60 grayscale")}>
          <AvatarTier
            userId={row.otherUserId!}
            avatarUrl={row.avatar ?? null}
            displayName={row.title}
            tier={asDisplayTier(row.otherTier)}
            size={44}
            noOpen
          />
        </div>
      ) : (
        <Avatar
          className={cn("h-12 w-12 border border-white/10", archived && "opacity-60 grayscale")}
        >
          {row.avatar ? <AvatarImage src={row.avatar} alt={row.title} /> : null}
          <AvatarFallback className="bg-white/[0.06] text-pearl text-sm">
            {initials(row.title)}
          </AvatarFallback>
        </Avatar>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3
            className={cn(
              "truncate text-[15px] font-semibold",
              archived ? "text-mist" : "text-pearl",
            )}
          >
            {isDm ? (
              <TierName
                name={row.title}
                tier={row.otherTier}
                fallbackColor={archived ? "text-mist" : "text-pearl"}
                verified={!!row.otherVerified}
              />
            ) : (
              row.title
            )}
          </h3>
        </div>

        {/* Context chips get their OWN line. Five of them shared the title row
            before, so a session name was squeezed into whatever was left —
            which is why the names read as noise. */}
        {(showsLifecycle(row) ||
          !!row.badge ||
          (row.kind === "session_dm" && row.contextTitle) ||
          (lc === "upcoming" && row.startAtMs) ||
          presence) && (
          <div className="mt-1 flex items-center gap-1.5 overflow-hidden">
            {presence && (
              <span
                className={cn(
                  "shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold",
                  presence.state === "online" ? "text-[var(--emerald-glow)]" : "text-mist",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    presence.state === "online" ? "bg-[var(--emerald-glow)]" : "bg-mist/50",
                  )}
                  aria-hidden
                />
                {presence.state === "online"
                  ? t("chats.presence.online")
                  : t("chats.presence.activeAgo", { minutes: presence.minutes })}
              </span>
            )}
            {row.badge === "session" && !archived && (
              <span className="shrink-0 rounded-full bg-[var(--emerald-core)]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--emerald-glow)]">
                {t("chats.label.session")}
              </span>
            )}
            {row.badge === "club" && (
              <span className="shrink-0 rounded-full bg-[var(--gold)]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--gold)]">
                {t("chats.label.club")}
              </span>
            )}
            {row.kind === "session_dm" && row.contextTitle && (
              <span className="min-w-0 truncate rounded-full border border-[var(--gold)]/30 bg-[var(--gold)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--gold)]">
                {row.contextTitle}
              </span>
            )}
            {/* Lifecycle belongs to a fixture. A DM is never "Live". */}
            {showsLifecycle(row) && <LifecycleChip lifecycle={lc} />}
            {lc === "upcoming" && row.startAtMs
              ? (() => {
                  const label = matchdayCountdown(row.startAtMs);
                  return label ? (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-[var(--gold)]/40 bg-[var(--gold)]/10 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--gold)]">
                      <CalendarClock className="h-3 w-3" aria-hidden />
                      {label}
                    </span>
                  ) : null;
                })()
              : null}
          </div>
        )}
        <p
          className={cn(
            "mt-0.5 truncate text-[13px] flex items-center gap-1",
            archived ? "text-mist" : "text-mist",
          )}
        >
          {row.readOnly && <Lock className="h-3 w-3 shrink-0" />}
          <span className="truncate">
            {row.previewKey ? t(row.previewKey, row.previewParams) : row.preview}
          </span>
        </p>
      </div>
      <div className="flex flex-col items-end gap-1">
        {row.ts && (
          <span className={cn("text-[11px]", archived ? "text-mist" : "text-mist")}>{row.ts}</span>
        )}
        {row.unread && !archived ? (
          <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-[var(--emerald-glow)] px-1.5 text-[10px] font-bold text-onyx">
            {row.unread}
          </span>
        ) : null}
      </div>
    </>
  );
});

function LifecycleChip({ lifecycle }: { lifecycle: NonNullable<ChatRow["lifecycle"]> }) {
  const { t } = useI18n();
  if (lifecycle === "active" || lifecycle === "upcoming") {
    const isLive = lifecycle === "active";
    return (
      <span
        className={cn(
          "shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
          isLive
            ? "bg-[var(--emerald-core)]/15 text-[var(--emerald-glow)]"
            : "bg-white/[0.06] text-mist",
        )}
      >
        {isLive ? <Radio className="h-2.5 w-2.5" /> : <CalendarClock className="h-2.5 w-2.5" />}
        {isLive ? t("chats.lifecycle.live") : t("chats.lifecycle.upcoming")}
      </span>
    );
  }
  if (lifecycle === "ended" || lifecycle === "locked") {
    return (
      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold text-mist">
        <Lock className="h-2.5 w-2.5" />
        {lifecycle === "locked" ? t("chats.lifecycle.locked") : t("chats.lifecycle.ended")}
      </span>
    );
  }
  if (lifecycle === "cancelled") {
    return (
      <span className="shrink-0 rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
        {t("chats.lifecycle.cancelled")}
      </span>
    );
  }
  if (lifecycle === "blocked") {
    return (
      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
        <Ban className="h-2.5 w-2.5" />
        {t("chats.lifecycle.blocked")}
      </span>
    );
  }
  return null;
}

function ChatsEmpty({ segment }: { segment?: ChatSegment }) {
  const { t } = useI18n();
  // "No conversations yet" is a lie when the inbox is full and you are simply
  // standing in an empty segment. Say which shelf is empty.
  const scoped = !!segment && segment !== "all";
  return (
    <div className="flex flex-col items-center justify-center px-8 pt-24 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-white/[0.04]">
        <MessageCircle className="h-6 w-6 text-mist" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-pearl">
        {scoped ? t("chats.empty.segment") : t("chats.empty.title")}
      </h3>
      <p className="mt-1 text-sm text-mist">
        {scoped ? t(`chats.segment.${segment}`) : t("chats.empty.description")}
      </p>
    </div>
  );
}

function UniversalSearchResults({
  q,
  loading,
  results,
}: {
  q: string;
  loading: boolean;
  results: ChatSearchResults | undefined;
}) {
  const { t } = useI18n();
  const openPlayer = useOpenPlayer();
  const totalCount =
    (results?.players.length ?? 0) + (results?.clubs.length ?? 0) + (results?.sessions.length ?? 0);

  return (
    <section
      aria-label={t("chats.search.across")}
      className="mx-4 mb-4 rounded-3xl border border-white/10 bg-white/[0.03] p-3"
    >
      <header className="flex items-center justify-between px-1 pb-2">
        <div className="flex items-center gap-2">
          <DiamondIcon className="h-3.5 w-3.5 text-[var(--emerald-glow)]" />
          <p className="text-[12px] font-semibold uppercase tracking-wide text-mist">
            {t("chats.search.resultsFor", { query: q })}
          </p>
        </div>
        {loading ? (
          <span className="text-[11px] text-mist">{t("chats.search.searching")}</span>
        ) : null}
      </header>

      {!loading && totalCount === 0 ? (
        <p className="px-3 pb-3 pt-2 text-[13px] text-mist">{t("chats.search.noResults")}</p>
      ) : null}

      {results && results.players.length > 0 && (
        <ResultGroup label={t("chats.results.players")} count={results.players.length}>
          {results.players.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => openPlayer(p.id)}
              className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-start active:bg-white/[0.04]"
            >
              <PlayerChip
                userId={p.id}
                avatarUrl={p.avatar_url}
                displayName={p.display_name ?? p.username ?? "Player"}
                tier={asDisplayTier(p.display_tier)}
                size="md"
                noOpen
                subline={
                  <span className="flex items-center gap-1.5">
                    <span className="truncate">{p.username ? `@${p.username}` : "—"}</span>
                    <MutualContextChip
                      ctx={{
                        sessions_together: p.mutual_sessions,
                        shared_clubs: p.shared_clubs,
                        is_friend: p.is_friend,
                      }}
                      variant="row"
                    />
                  </span>
                }
                className="flex-1 min-w-0"
              />
            </button>
          ))}
        </ResultGroup>
      )}

      {results && results.clubs.length > 0 && (
        <ResultGroup label={t("chats.results.clubs")} count={results.clubs.length}>
          {results.clubs.map((c) => (
            <Link
              key={c.id}
              to="/clubs/$clubId"
              params={{ clubId: c.id }}
              className="flex items-center gap-3 rounded-2xl px-2 py-2 active:bg-white/[0.04]"
            >
              <Avatar className="h-10 w-10 border border-white/10">
                {c.logo_url ? <AvatarImage src={c.logo_url} alt={c.name} /> : null}
                <AvatarFallback className="bg-white/[0.06] text-pearl text-xs">
                  {initials(c.name)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[14px] font-semibold text-pearl">{c.name}</p>
                  {c.is_member && (
                    <span className="rounded-full bg-[var(--gold)]/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--gold)]">
                      {t("chats.results.member")}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 flex items-center gap-1 text-[12px] text-mist">
                  <Users className="h-3 w-3" />
                  {t("chats.results.members", { count: c.member_count })}
                </p>
              </div>
            </Link>
          ))}
        </ResultGroup>
      )}

      {results && results.sessions.length > 0 && (
        <ResultGroup label={t("chats.results.sessions")} count={results.sessions.length}>
          {results.sessions.map((s) => (
            <Link
              key={s.id}
              to="/sessions/$sessionId"
              params={{ sessionId: s.id }}
              className="flex items-center gap-3 rounded-2xl px-2 py-2 active:bg-white/[0.04]"
            >
              <div className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.04]">
                <CalendarClock className="h-4 w-4 text-[var(--emerald-glow)]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[14px] font-semibold text-pearl">{s.title}</p>
                  {s.is_participant && (
                    <span className="rounded-full bg-[var(--emerald-core)]/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--emerald-glow)]">
                      {t("chats.results.joined")}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-mist">
                  {s.venue_name && (
                    <>
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{s.venue_name}</span>
                      <span>·</span>
                    </>
                  )}
                  <span>{formatDmTimestamp(s.start_at)}</span>
                </p>
              </div>
            </Link>
          ))}
        </ResultGroup>
      )}
    </section>
  );
}

function ResultGroup({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-1">
      <p className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-mist">
        {label} · {count}
      </p>
      <div className="flex flex-col">{children}</div>
    </div>
  );
}

function RequestsEmpty() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center justify-center px-8 pt-24 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-white/[0.04]">
        <Mail className="h-6 w-6 text-mist" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-pearl">{t("chats.requests.emptyTitle")}</h3>
      <p className="mt-1 text-sm text-mist">{t("chats.requests.emptyDescription")}</p>
    </div>
  );
}

/* --------------------------------- data --------------------------------- */

async function fetchChats(): Promise<ChatRow[]> {
  const uid = getClientUserId();
  if (!uid) return [];

  const sessionCols =
    "id, title, start_at, end_at, venue_name, host_id, status, chat_status, chat_read_only, chat_locked_at";

  const [hosted, joined, clubs] = await Promise.all([
    supabase
      .from("sessions")
      .select(sessionCols)
      .eq("host_id", uid)
      .order("start_at", { ascending: false })
      .limit(40),
    supabase
      .from("session_participants")
      .select(`session_id, status, sessions!inner(${sessionCols})`)
      .eq("user_id", uid)
      // Active membership only (conv-B): kicked/left rows are history and must
      // not keep dead sessions in the inbox. Matches the server chat gate
      // (is_session_unlocked requires joined/attended).
      .in("status", ["joined", "attended"])
      .limit(60),
    supabase
      .from("club_members")
      .select("role, clubs:clubs(id, name, logo_url, listing_kind)")
      .eq("user_id", uid)
      .in("role", ["member", "admin", "owner"]),
  ]);

  const sessionMap = new Map<string, ChatRow>();
  (hosted.data ?? []).forEach((s: any) => sessionMap.set(s.id, sessionRow(s, true, "joined")));
  (joined.data ?? []).forEach((row: any) => {
    const s = row.sessions;
    if (!s || sessionMap.has(s.id)) return;
    sessionMap.set(s.id, sessionRow(s, false, row.status));
  });

  // Real unread counts: read markers + per-session count of messages from
  // other users newer than my last_read_at. Skip archived rows where we
  // already suppress the badge in render.
  const activeSessionIds = Array.from(sessionMap.values())
    .filter((r) => !["ended", "cancelled", "locked", "blocked"].includes(r.lifecycle ?? "active"))
    .map((r) => r.refId);

  if (activeSessionIds.length) {
    const { data: reads } = await supabase
      .from("session_chat_reads")
      .select("session_id, last_read_at")
      .eq("user_id", uid)
      .in("session_id", activeSessionIds);
    const readMap = new Map<string, string>();
    for (const r of reads ?? []) readMap.set(r.session_id, r.last_read_at);

    const EPOCH = "1970-01-01T00:00:00Z";
    const counts = await Promise.all(
      activeSessionIds.map(async (sid) => {
        const readCutoff = readMap.get(sid) ?? EPOCH;
        const { data: mine } = await supabase
          .from("session_chat_messages")
          .select("created_at")
          .eq("session_id", sid)
          .eq("user_id", uid)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const cutoff =
          mine?.created_at && mine.created_at > readCutoff ? mine.created_at : readCutoff;
        const { count } = await supabase
          .from("session_chat_messages")
          .select("id", { count: "exact", head: true })
          .eq("session_id", sid)
          .neq("user_id", uid)
          .neq("kind", "system")
          .gt("created_at", cutoff)
          .is("deleted_at", null);
        return [sid, count ?? 0] as const;
      }),
    );
    for (const [sid, n] of counts) {
      const row = sessionMap.get(sid);
      if (row) row.unread = n;
    }
  }

  const qualifyingClubs = ((clubs.data ?? []) as any[])
    .filter((row: any) => row?.clubs && qualifiesAsMyClub({ role: row.role, club: row.clubs }))
    .map((row: any) => ({ ...row.clubs, role: row.role }));

  const clubRows: ChatRow[] = qualifyingClubs.map((c: any) => {
    return {
      id: `club-${c.id}`,
      kind: "club",
      refId: c.id,
      title: c.name,
      preview: "",
      previewKey: "chats.message.noMessages",
      avatar: c.logo_url,
      badge: "club",
      isGroup: true,
      lifecycle: "active",
    };
  });

  const clubIds = qualifyingClubs.map((c: any) => c.id);
  if (clubIds.length > 0) {
    try {
      const { data: channels, error: chanErr } = await (supabase as any)
        .from("club_chat_channels")
        .select("id, club_id")
        .in("club_id", clubIds);

      if (!chanErr && channels && channels.length > 0) {
        const chanMap = new Map<string, string>();
        for (const ch of channels) chanMap.set(ch.id, ch.club_id);
        const chanIds = channels.map((ch: any) => ch.id);

        const { data: latestMsgs, error: msgErr } = await (supabase as any)
          .from("club_chat_messages")
          .select("channel_id, body, created_at, deleted_at")
          .in("channel_id", chanIds)
          .is("deleted_at", null)
          .order("created_at", { ascending: false });

        if (!msgErr && latestMsgs) {
          const latestByClub = new Map<string, any>();
          for (const m of latestMsgs) {
            const cid = chanMap.get(m.channel_id);
            if (cid && !latestByClub.has(cid)) {
              latestByClub.set(cid, m);
            }
          }
          for (const r of clubRows) {
            const m = latestByClub.get(r.refId);
            if (m) {
              r.preview = m.body ?? "";
              r.previewKey = undefined;
              r.ts = formatDmTimestamp(m.created_at);
              r.sortTs = new Date(m.created_at).getTime();
            }
          }
        }
      }
    } catch {
      // Degrades gracefully if relations are pending migration
    }
  }

  // ---- DM threads --------------------------------------------------------
  const directRows: ChatRow[] = [];
  const { data: threads } = await supabase
    .from("dm_threads")
    .select("id, user_a, user_b, last_message_at")
    .or(`user_a.eq.${uid},user_b.eq.${uid}`)
    .order("last_message_at", { ascending: false })
    .limit(80);

  if (threads && threads.length) {
    const otherIds = Array.from(
      new Set(threads.map((t: any) => (t.user_a === uid ? t.user_b : t.user_a))),
    );
    const threadIds = threads.map((t: any) => t.id);

    const [profilesRes, readsRes, lastMsgsRes, presenceRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, display_name, avatar_url, username, display_tier, is_verified")
        .in("id", otherIds),
      supabase
        .from("dm_reads")
        .select("thread_id, last_read_at")
        .eq("user_id", uid)
        .in("thread_id", threadIds),
      supabase
        .from("dm_messages")
        .select("thread_id, body, kind, sender_id, created_at, deleted_at")
        .in("thread_id", threadIds)
        .order("created_at", { ascending: false })
        .limit(threadIds.length * 6),
      // Presence is readable with the caller's own client (own-row write RLS,
      // public read) — the same read player-identity and the People-you-may-know
      // rail already do. One batched query, never one per row.
      supabase.from("user_presence").select("user_id, last_seen_at").in("user_id", otherIds),
    ]);

    const seenBy = new Map<string, string>();
    for (const r of presenceRes.data ?? []) {
      if (r?.user_id && r?.last_seen_at) seenBy.set(r.user_id, r.last_seen_at);
    }
    const profById = new Map<string, any>();
    for (const p of profilesRes.data ?? []) profById.set(p.id, p);
    const readBy = new Map<string, string>();
    for (const r of readsRes.data ?? []) readBy.set(r.thread_id, r.last_read_at);
    const latestBy = new Map<string, any>();
    for (const m of lastMsgsRes.data ?? []) {
      if (!latestBy.has(m.thread_id)) latestBy.set(m.thread_id, m);
    }

    // Unread counts in parallel
    const EPOCH = "1970-01-01T00:00:00Z";
    const unreadCounts = await Promise.all(
      threadIds.map(async (tid: string) => {
        const readCutoff = readBy.get(tid) ?? EPOCH;
        const { data: mine } = await supabase
          .from("dm_messages")
          .select("created_at")
          .eq("thread_id", tid)
          .eq("sender_id", uid)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const cutoff =
          mine?.created_at && mine.created_at > readCutoff ? mine.created_at : readCutoff;
        const { count } = await supabase
          .from("dm_messages")
          .select("id", { count: "exact", head: true })
          .eq("thread_id", tid)
          .neq("sender_id", uid)
          .gt("created_at", cutoff)
          .is("deleted_at", null);
        return [tid, count ?? 0] as const;
      }),
    );
    const unreadMap = new Map(unreadCounts);

    for (const t of threads as any[]) {
      const otherId = t.user_a === uid ? t.user_b : t.user_a;
      const prof = profById.get(otherId);
      const last = latestBy.get(t.id);
      const ts = last?.created_at ?? t.last_message_at;
      const previewBody = last?.deleted_at
        ? "Message deleted"
        : last?.kind === "image"
          ? "📷 Photo"
          : last?.kind === "audio"
            ? "🎤 Voice message"
            : last?.kind === "text"
              ? (last.body ?? "")
              : last?.kind
                ? `[${last.kind}]`
                : "Say salaam";
      const mine = last && last.sender_id === uid;
      directRows.push({
        id: `direct-${t.id}`,
        kind: "direct",
        refId: t.id,
        otherUserId: otherId,
        otherTier: prof?.display_tier ?? null,
        otherVerified: !!prof?.is_verified,
        otherLastSeenAt: seenBy.get(otherId) ?? null,

        title: prof?.display_name ?? prof?.username ?? "Player",
        preview: previewBody,
        previewKey:
          mine && previewBody
            ? "chats.preview.you"
            : last?.deleted_at
              ? "chats.message.deleted"
              : last?.kind === "image"
                ? "chats.message.photo"
                : last?.kind === "audio"
                  ? "chats.message.voiceMessage"
                  : undefined,
        previewParams: mine && previewBody ? { message: previewBody } : undefined,
        avatar: prof?.avatar_url ?? null,
        unread: unreadMap.get(t.id) ?? 0,
        ts: ts ? formatDmTimestamp(ts) : null,
        sortTs: ts ? new Date(ts).getTime() : 0,
        lifecycle: "active",
      });
    }
  }

  const hostDmRows = await fetchSessionDmRows(uid);

  // Sort: directs by latest message recency first, then sessions, then clubs.
  const sessionRows = Array.from(sessionMap.values());
  directRows.push(...hostDmRows);
  directRows.sort((a, b) => (b.sortTs ?? 0) - (a.sortTs ?? 0));
  return [...directRows, ...sessionRows, ...clubRows];
}

/**
 * Private host↔player threads. They live in their own table and were missing
 * from this list entirely, so a host's private message to a player never
 * reached the player's inbox. See src/lib/session-dm-inbox.ts.
 */
async function fetchSessionDmRows(uid: string): Promise<ChatRow[]> {
  const { data: msgs } = await supabase
    .from("session_dm_messages")
    .select("session_id, participant_user_id, sender_id, body, media_url, hidden_at, created_at")
    .order("created_at", { ascending: false })
    .limit(400);
  const messages = (msgs ?? []) as SessionDmMessageRow[];
  if (messages.length === 0) return [];

  const sessionIds = Array.from(new Set(messages.map((m) => m.session_id)));
  const { data: sessionRows } = await supabase
    .from("sessions")
    .select("id, title, host_id")
    .in("id", sessionIds);
  const hostBySession = new Map<string, string | null>(
    (sessionRows ?? []).map((r: any) => [r.id as string, (r.host_id ?? null) as string | null]),
  );
  const titleBySession = new Map<string, string>(
    (sessionRows ?? []).map((r: any) => [r.id as string, (r.title ?? "Session") as string]),
  );

  const threads = groupSessionDmThreads(messages, uid, hostBySession);
  if (threads.length === 0) return [];

  const peerIds = Array.from(
    new Set(threads.map((t) => t.peerUserId).filter((id): id is string => !!id)),
  );
  const { data: profs } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url, display_tier, is_verified")
    .in("id", peerIds.length > 0 ? peerIds : ["00000000-0000-0000-0000-000000000000"]);
  const profById = new Map((profs ?? []).map((p: any) => [p.id as string, p]));

  const { data: reads } = await supabase
    .from("session_dm_reads")
    .select("session_id, peer_user_id, last_read_at")
    .eq("reader_user_id", uid);
  const readAt = new Map(
    (reads ?? []).map((r: any) => [`${r.session_id}:${r.peer_user_id}`, r.last_read_at as string]),
  );

  return threads.map((t) => {
    const prof = t.peerUserId ? profById.get(t.peerUserId) : null;
    const preview = previewFor(t);
    const lastRead = t.peerUserId ? (readAt.get(`${t.sessionId}:${t.peerUserId}`) ?? null) : null;
    return {
      id: `session-dm-${threadKey(t.sessionId, t.participantUserId)}`,
      kind: "session_dm" as const,
      refId: t.sessionId,
      sessionId: t.sessionId,
      participantUserId: t.participantUserId,
      contextTitle: titleBySession.get(t.sessionId) ?? "Session",
      title: prof?.display_name ?? prof?.username ?? (t.viewerIsHost ? "Player" : "Host"),
      preview: t.lastFromMe ? `You: ${preview}` : preview,
      avatar: prof?.avatar_url ?? null,
      otherUserId: t.peerUserId ?? undefined,
      otherTier: prof?.display_tier ?? null,
      otherVerified: !!prof?.is_verified,
      unread: unreadCount(messages, t, uid, lastRead),
      ts: formatDmTimestamp(t.lastAt),
      sortTs: new Date(t.lastAt).getTime(),
    } satisfies ChatRow;
  });
}

const GRACE_MS = 3 * 60 * 60 * 1000;

function classifyLifecycle(s: any, partStatus: string): NonNullable<ChatRow["lifecycle"]> {
  if (partStatus === "kicked") return "blocked";
  if (s.status === "cancelled" || s.chat_status === "cancelled") return "cancelled";
  if (s.chat_status === "locked") return "locked";
  if (s.chat_status === "ended") return "ended";
  const start = s.start_at ? new Date(s.start_at).getTime() : null;
  const end = s.end_at ? new Date(s.end_at).getTime() : start ? start + 2 * 60 * 60 * 1000 : null;
  if (end && end + GRACE_MS < Date.now()) return "locked";
  if (s.status === "live") return "active";
  if (start && start > Date.now()) return "upcoming";
  return "active";
}

function sessionRow(s: any, isHost: boolean, partStatus: string): ChatRow {
  const start = s.start_at ? new Date(s.start_at) : null;
  const lifecycle = classifyLifecycle(s, partStatus);
  const live = lifecycle === "active" && s.status === "live";
  const readOnly =
    Boolean(s.chat_read_only) ||
    lifecycle === "ended" ||
    lifecycle === "locked" ||
    lifecycle === "cancelled" ||
    lifecycle === "blocked";
  const preview =
    lifecycle === "cancelled"
      ? "Session cancelled"
      : lifecycle === "blocked"
        ? "You no longer have access"
        : lifecycle === "ended"
          ? "Chat archived"
          : lifecycle === "locked"
            ? "Chat locked"
            : live
              ? "Live now"
              : isHost
                ? "You're hosting"
                : "Pre-match huddle";
  return {
    id: `session-${s.id}`,
    kind: "session",
    refId: s.id,
    title: s.title ?? "Session",
    preview,
    previewKey:
      lifecycle === "cancelled"
        ? "chats.status.sessionCancelled"
        : lifecycle === "blocked"
          ? "chats.status.noAccess"
          : lifecycle === "ended"
            ? "chats.status.archived"
            : lifecycle === "locked"
              ? "chats.status.locked"
              : live
                ? "chats.status.liveNow"
                : isHost
                  ? "chats.status.hosting"
                  : "chats.status.prematch",
    badge: "session",
    isGroup: true,
    isHost,
    ts: start ? formatDmTimestamp(start) : null,
    unread: 0,
    lifecycle,
    readOnly,
    startAtMs: start ? start.getTime() : null,
  };
}

/**
 * Match-day countdown for an upcoming session, at render granularity (not a
 * per-second ticker — this renders inside a list). Returns null once kickoff
 * has passed so the pill disappears exactly when the session goes live.
 */
function matchdayCountdown(startAtMs: number): string | null {
  const diff = startAtMs - Date.now();
  if (diff <= 0) return null;
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `Kickoff in ${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Kickoff in ${hours}h`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Kickoff tomorrow";
  return `Kickoff in ${days}d`;
}

function initials(s: string) {
  return (
    s
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "·"
  );
}
