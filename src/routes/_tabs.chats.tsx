import { createFileRoute, Link } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useQuery } from "@tanstack/react-query";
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
  Users,
  MapPin,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import { useChatsUnreadSnapshot } from "@/hooks/use-chats-unread-total";
import { readForSessionActor as readForActor } from "@/lib/session-query-actor";
import { loadInboxPages } from "@/lib/chat-inbox-pages";
import { projectInboxRecords, type ChatRow } from "@/lib/chat-inbox-projection";
import { nextRecurringChats, tagRecurringSessionRows, type SessionRecurrenceMeta } from "@/lib/chat-inbox-recurrence";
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
import { threadKey } from "@/lib/session-dm-inbox";
import { formatDmTimestamp } from "@/lib/dm-format";

export const Route = createFileRoute("/_tabs/chats")({
  component: () => (
    <FeatureGate feature="chats">
      <ChatsPage />
    </FeatureGate>
  ),
});

type TopTab = "chats" | "requests";

function ChatsPage() {
  const uid = useUserId();
  const unread = useChatsUnreadSnapshot();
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

  const listRequestsFn = useServerFn(listIncomingFriendRequests);
  const { data: requestsList } = useQuery({
    queryKey: ["friend-requests-incoming", uid],
    queryFn: async () => (await readForActor(uid ?? null, () => listRequestsFn())) ?? null,
    enabled: !!uid,
    staleTime: 30_000,
  });
  const requestCount = unread.summary?.counts.get("request:pending") ?? requestsList?.length ?? 0;
  const {
    data: baseRows = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<ChatRow[]>({
    queryKey: ["chats-overview", uid],
    queryFn: async ({ signal }) => (await readForActor(uid ?? null, () => fetchChats(uid!, signal))) ?? [],
    enabled: !!uid,
    staleTime: 15_000,
    refetchOnMount: "always",
  });

  const rows = useMemo(() => baseRows.map((row) => ({
    ...row,
    unread: unread.summary?.counts.get(row.kind === "session_dm"
      ? `session_dm:${threadKey(row.refId, row.participantUserId!)}`
      : `${row.kind}:${row.refId}`),
  })), [baseRows, unread.summary]);

  const debouncedQ = useDebounce(q.trim(), 250);
  const searchActive = debouncedQ.length >= 2 && tab === "chats";
  const runSearch = useServerFn(searchChatsUniverse);
  const { data: searchResults, isFetching: searchLoading } = useQuery<ChatSearchResults>({
    queryKey: ["chats-universal-search", uid, debouncedQ],
    queryFn: async () => (await readForActor(uid ?? null, () => runSearch({ data: { q: debouncedQ } }))) ?? { players: [], clubs: [], sessions: [] },
    enabled: searchActive && !!uid,
    staleTime: 30_000,
  });

  // Advance recurring conversations at the actual session end, not after
  // the chat transcript's 3-hour grace. A one-shot timer tracks the closest
  // known end rather than polling every second or requiring a manual reload.
  const [seriesNow, setSeriesNow] = useState(() => Date.now());
  useEffect(() => {
    const nearestEnd = rows
      .filter((row) => row.kind === "session" && row.recurrenceSeriesId)
      .map((row) => row.recurrenceEndsAtMs)
      .filter((end): end is number => end != null && Number.isFinite(end) && end > seriesNow)
      .reduce((min, end) => Math.min(min, end), Number.POSITIVE_INFINITY);
    const delay = Number.isFinite(nearestEnd)
      ? Math.min(2_147_483_647, Math.max(100, nearestEnd - Date.now() + 25))
      : null;
    const timer = delay === null ? null : window.setTimeout(() => setSeriesNow(Date.now()), delay);
    const onVisible = () => {
      if (document.visibilityState === "visible") setSeriesNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [rows, seriesNow]);

  // Archived is a shelf, not a segment: an ended session and a blocked person
  // are both "done with", and mixing them into the live list is what made the
  // inbox feel like a pile.
  const live = useMemo(() => {
    const shelf = rows.filter((r) => isArchivedRow(r) === showArchived);
    // Keep historic transcripts available directly and through Archive;
    // advance one current/next occurrence at end_at automatically.
    return showArchived ? shelf : nextRecurringChats(shelf, seriesNow);
  }, [rows, showArchived, seriesNow]);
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
      <h1 className="sr-only">{t("chats.tab.chats")}</h1>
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
        {unread.isError && (
          <div role="status" className="mb-3 flex items-center justify-between gap-3 px-4 text-sm text-mist">
            <span>{t("chats.unreadUnavailable")}</span>
            <button type="button" className="shrink-0 underline" onClick={() => void unread.refetch()}>{t("common.retry")}</button>
          </div>
        )}
        {tab === "requests" ? (
          requestCount > 0 ? (
            <div className="w-full">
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
                className="w-full divide-y divide-border/40 pb-24"
                data-testid="chats-card-list"
              >
                {filtered.map((row) => (
                  <li key={row.id}>
                    {row.kind === "session" ? (
                      <Link
                        to="/sessions/$sessionId/chat"
                        params={{ sessionId: row.refId }}
                        state={{ from: "/chats" } as never}
                        className="flex items-center gap-3 px-4 py-3 active:bg-white/[0.03]"
                      >
                        <ChatRowBody row={row} />
                      </Link>
                    ) : row.kind === "club" ? (
                      <Link
                        to="/clubs/$clubId/chat"
                        params={{ clubId: row.refId }}
                        state={{ from: "/chats" } as never}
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
          <div
            data-testid="chat-row-chips"
            className="mt-1 flex items-center gap-1.5 overflow-x-auto touch-pan-x no-scrollbar whitespace-nowrap"
          >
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
  // T084 — an active conversation reads as a presence dot, not a "LIVE"
  // shout: liveness belongs to a fixture, and a chat row is not one.
  if (lifecycle === "active") {
    return (
      <span
        role="img"
        aria-label={t("chats.lifecycle.live")}
        data-testid="chat-active-dot"
        className="shrink-0 inline-block h-2 w-2 rounded-full bg-[var(--emerald-glow)]"
      />
    );
  }
  if (lifecycle === "upcoming") {
    return (
      <span
        className={cn(
          "shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
          "bg-white/[0.06] text-mist",
        )}
      >
        <CalendarClock className="h-3 w-3" />
        {t("chats.lifecycle.upcoming")}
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
                  <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-pearl">{c.name}</p>
                  {c.is_member && (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--gold)]/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--gold)]">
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
                  <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-pearl">{s.title}</p>
                  {s.is_participant && (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--emerald-core)]/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--emerald-glow)]">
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

async function fetchChats(uid: string, signal?: AbortSignal): Promise<ChatRow[]> {
  const records = await loadInboxPages(uid, async (after, abort) => {
    let query = (supabase as any).rpc("get_my_chat_inbox_page", { p_after: after, p_limit: 100 });
    if (abort) query = query.abortSignal(abort);
    const { data, error } = await query;
    if (error) throw new Error("Chat inbox unavailable");
    return data;
  }, signal);

  const rows = projectInboxRecords(records, uid);
  const ids = rows.filter((row) => row.kind === "session").map((row) => row.refId);
  if (ids.length < 2) return rows;

  // The thin inbox RPC intentionally excludes private recurrence metadata.
  // Fetch only sessions already visible under this caller's normal RLS, in
  // batches, with no privileged role and no assumption that equal titles
  // identify the same series. On a failed metadata read preserve every row.
  const metadata: SessionRecurrenceMeta[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    if (signal?.aborted) throw new Error("Inbox request cancelled");
    let query = supabase.from("sessions")
      .select("id,parent_session_id,recurrence_rule,end_at").in("id", ids.slice(i, i + 100));
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    if (error) return rows;
    metadata.push(...(data ?? []) as SessionRecurrenceMeta[]);
  }
  return tagRecurringSessionRows(rows, metadata);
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
