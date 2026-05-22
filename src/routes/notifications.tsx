import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, type PanInfo } from "framer-motion";
import {
  ArrowLeft,
  BellOff,
  CheckCheck,
  RefreshCw,
  Megaphone,
  Calendar,
  Users,
  Trophy,
  CloudRain,
  Sparkles,
  ShieldCheck,
  Tag,
  Activity,
  VolumeX,
  Inbox,
  Search,
  X,
  Settings as SettingsIcon,
  Check,
  Mail,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  listMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  quietCategory,
  type NotifFeedRow,
} from "@/lib/notifications-feed.functions";
import { NotificationListSkeleton } from "@/components/notifications/NotificationListSkeleton";
import { FriendRequestsCard } from "@/components/social/FriendRequestsCard";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { toast } from "sonner";

export const Route = createFileRoute("/notifications")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Notifications — ILWIR" }] }),
  component: NotificationsPage,
});

/** Category → icon + accent tone. Keeps the feed visually scannable. */
const CATEGORY_META: Record<
  string,
  { icon: any; label: string; tone: string; ring: string }
> = {
  session_reminder: { icon: Calendar, label: "Session", tone: "text-emerald-300", ring: "ring-emerald-400/30" },
  host_op:          { icon: Megaphone, label: "Host",    tone: "text-amber-300",  ring: "ring-amber-400/30" },
  club:             { icon: Users,     label: "Club",    tone: "text-sky-300",    ring: "ring-sky-400/30" },
  tournament:       { icon: Trophy,    label: "Tourney", tone: "text-violet-300", ring: "ring-violet-400/30" },
  mvp:              { icon: Trophy,    label: "MVP",     tone: "text-amber-200",  ring: "ring-amber-300/40" },
  achievement:      { icon: Sparkles,  label: "Reward",  tone: "text-amber-300",  ring: "ring-amber-400/30" },
  weather:          { icon: CloudRain, label: "Weather", tone: "text-sky-200",    ring: "ring-sky-300/30" },
  admin_broadcast:  { icon: Megaphone, label: "Notice",  tone: "text-rose-200",   ring: "ring-rose-300/30" },
  promo:            { icon: Tag,       label: "Drop",    tone: "text-fuchsia-300",ring: "ring-fuchsia-400/30" },
  security:         { icon: ShieldCheck, label: "Security", tone: "text-emerald-200", ring: "ring-emerald-300/40" },
  system:           { icon: Activity,  label: "System",  tone: "text-zinc-200",   ring: "ring-zinc-400/20" },
};

const REMINDER_CATS = new Set(["session_reminder", "host_op", "tournament", "weather"]);
const ANNOUNCE_CATS = new Set(["admin_broadcast", "promo", "club", "mvp", "achievement"]);

function metaFor(cat: string | null) {
  return (cat && CATEGORY_META[cat]) || CATEGORY_META.system;
}

function relTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.round(diff / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

function dayBucket(iso: string): string {
  const now = new Date();
  const d = new Date(iso);
  const day = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const today = day(now);
  const yesterday = day(new Date(now.getTime() - 86_400_000));
  const k = day(d);
  if (k === today) return "Today";
  if (k === yesterday) return "Yesterday";
  const ageDays = (now.getTime() - d.getTime()) / 86_400_000;
  if (ageDays < 7) return "This week";
  return "Earlier";
}

type QuickFilter = "all" | "unread" | "reminders" | "announcements";

const QUERY_KEY = ["my-notifications-paged"] as const;

type Page = Awaited<ReturnType<typeof listMyNotifications>>;

function NotificationsPage() {
  const qc = useQueryClient();
  const lapsed = useIsAuthLapsed();
  const navigate = useNavigate();

  const listFn = useServerFn(listMyNotifications);
  const markFn = useServerFn(markNotificationRead);
  const markAllFn = useServerFn(markAllNotificationsRead);
  const quietFn = useServerFn(quietCategory);

  const {
    data,
    isLoading,
    isRefetching,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ pageParam }) =>
      listFn({ data: { limit: 25, before: pageParam ?? undefined } }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.hasMore ? last.nextBefore : undefined),
    enabled: !lapsed,
    refetchOnWindowFocus: true,
  });

  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  const allRows: NotifFeedRow[] = useMemo(
    () => (data?.pages ?? []).flatMap((p) => p.rows),
    [data],
  );

  const unread = data?.pages?.[0]?.unread ?? 0;

  // Per-bucket unread counters (computed across loaded pages).
  const counts = useMemo(() => {
    let reminders = 0;
    let announcements = 0;
    const byCat = new Map<string, number>();
    for (const r of allRows) {
      if (r.read_at) continue;
      if (r.category) {
        byCat.set(r.category, (byCat.get(r.category) ?? 0) + 1);
        if (REMINDER_CATS.has(r.category)) reminders++;
        else if (ANNOUNCE_CATS.has(r.category)) announcements++;
      }
    }
    return { reminders, announcements, byCat };
  }, [allRows]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) if (r.category) set.add(r.category);
    return [...set];
  }, [allRows]);

  const filtered = useMemo<NotifFeedRow[]>(() => {
    let rows = allRows;
    if (quickFilter === "unread") rows = rows.filter((r) => !r.read_at);
    else if (quickFilter === "reminders")
      rows = rows.filter((r) => r.category && REMINDER_CATS.has(r.category));
    else if (quickFilter === "announcements")
      rows = rows.filter((r) => r.category && ANNOUNCE_CATS.has(r.category));
    if (categoryFilter) rows = rows.filter((r) => r.category === categoryFilter);
    const q = search.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          (r.body ?? "").toLowerCase().includes(q) ||
          (r.campaign_id ?? "").toLowerCase().includes(q),
      );
    }
    return rows;
  }, [allRows, quickFilter, categoryFilter, search]);

  const grouped = useMemo(() => {
    const map = new Map<string, NotifFeedRow[]>();
    for (const r of filtered) {
      const k = dayBucket(r.created_at);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return [...map.entries()];
  }, [filtered]);

  // Optimistic mark-as-read across paged cache.
  const patchRow = (id: string, patch: Partial<NotifFeedRow>) => {
    qc.setQueryData<{ pages: Page[]; pageParams: unknown[] }>(QUERY_KEY, (old) => {
      if (!old) return old;
      return {
        ...old,
        pages: old.pages.map((p, idx) => ({
          ...p,
          rows: p.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
          unread: idx === 0 ? Math.max(0, p.unread - (patch.read_at ? 1 : 0)) : p.unread,
        })),
      };
    });
  };

  const markMut = useMutation({
    mutationFn: (id: string) => markFn({ data: { id } }),
    onMutate: (id) => {
      patchRow(id, { read_at: new Date().toISOString() });
    },
    onError: () => {
      qc.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  const markAllMut = useMutation({
    mutationFn: () => markAllFn(),
    onSuccess: () => {
      toast.success("All caught up");
      qc.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  // Quiet (+ undo). `on:false` re-enables the category, restoring delivery.
  const quietMut = useMutation({
    mutationFn: (vars: { cat: string; on: boolean }) =>
      quietFn({ data: { category: vars.cat as any, on: vars.on } }),
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  function applyQuiet(cat: string) {
    quietMut.mutate(
      { cat, on: true },
      {
        onSuccess: () => {
          const label = cat === "all" ? "everything" : metaFor(cat).label;
          toast.success(`Quieted ${label}`, {
            action: {
              label: "Undo",
              onClick: () => {
                quietMut.mutate(
                  { cat, on: false },
                  {
                    onSuccess: () => toast.success(`Restored ${label}`),
                  },
                );
              },
            },
          });
        },
      },
    );
  }

  const openRow = (row: NotifFeedRow) => {
    if (!row.read_at) markMut.mutate(row.id);
    if (row.link) {
      if (row.link.startsWith("/")) navigate({ to: row.link as any });
      else window.open(row.link, "_blank", "noopener");
    }
  };

  // Infinite scroll sentinel.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && hasNextPage && !isFetchingNextPage) {
            fetchNextPage();
          }
        }
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div className="min-h-screen pb-[calc(var(--bottom-nav-h)+4rem)] bg-gradient-to-b from-[#020607] via-[#03100c] to-[#020607]">
      {/* Cinematic header */}
      <header className="sticky top-0 z-30 border-b border-emerald-500/10 bg-[#02080a]/80 backdrop-blur-xl">
        <div className="flex items-center gap-3 px-4 py-3">
          <Link to="/" aria-label="Back" className="-ml-1 p-2 text-emerald-100/80 hover:text-emerald-100">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-lg font-semibold tracking-tight text-emerald-50">
              Notifications
            </h1>
            <div className="text-[11px] uppercase tracking-[0.18em] text-emerald-300/50">
              {unread > 0 ? `${unread} unread` : "All caught up"}
            </div>
          </div>
          <button
            onClick={() => setSearchOpen((s) => !s)}
            className={`p-2 ${searchOpen ? "text-emerald-100" : "text-emerald-200/60 hover:text-emerald-100"}`}
            aria-label="Search"
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            onClick={() => refetch()}
            className="p-2 text-emerald-200/60 hover:text-emerald-100"
            aria-label="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${isRefetching ? "animate-spin" : ""}`} />
          </button>
          <Link
            to={"/settings/notifications" as any}
            className="p-2 text-emerald-200/60 hover:text-emerald-100"
            aria-label="Notification settings"
          >
            <SettingsIcon className="h-4 w-4" />
          </Link>
          {unread > 0 && (
            <button
              onClick={() => markAllMut.mutate()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-400/20"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all
            </button>
          )}
        </div>

        {/* Search bar */}
        <AnimatePresence initial={false}>
          {searchOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="px-3 overflow-hidden"
            >
              <div className="mb-2 flex items-center gap-2 rounded-full border border-emerald-400/20 bg-black/40 px-3 py-1.5">
                <Search className="h-3.5 w-3.5 text-emerald-300/60" />
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title, body, or campaign…"
                  className="flex-1 bg-transparent text-sm text-emerald-50 placeholder:text-emerald-300/30 outline-none"
                />
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    aria-label="Clear"
                    className="text-emerald-300/60 hover:text-emerald-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick filter rail (Reminders / Announcements) */}
        <div className="px-3 pb-2 flex gap-1.5 overflow-x-auto scrollbar-hide">
          <FilterChip
            active={quickFilter === "all" && !categoryFilter}
            onClick={() => {
              setQuickFilter("all");
              setCategoryFilter(null);
            }}
            label="All"
          />
          <FilterChip
            active={quickFilter === "unread"}
            onClick={() => {
              setQuickFilter("unread");
              setCategoryFilter(null);
            }}
            label={`Unread${unread > 0 ? ` · ${unread}` : ""}`}
          />
          <FilterChip
            active={quickFilter === "reminders"}
            onClick={() => {
              setQuickFilter("reminders");
              setCategoryFilter(null);
            }}
            label={
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3 w-3 text-emerald-300" />
                Reminders
                {counts.reminders > 0 && <CounterPill n={counts.reminders} />}
              </span>
            }
          />
          <FilterChip
            active={quickFilter === "announcements"}
            onClick={() => {
              setQuickFilter("announcements");
              setCategoryFilter(null);
            }}
            label={
              <span className="inline-flex items-center gap-1">
                <Megaphone className="h-3 w-3 text-rose-200" />
                Announcements
                {counts.announcements > 0 && <CounterPill n={counts.announcements} />}
              </span>
            }
          />
        </div>

        {/* Category sub-rail */}
        {categories.length > 0 && (
          <div className="px-3 pb-3 flex gap-1.5 overflow-x-auto scrollbar-hide">
            {categories.map((c) => {
              const m = metaFor(c);
              const Icon = m.icon;
              const n = counts.byCat.get(c) ?? 0;
              return (
                <FilterChip
                  key={c}
                  active={categoryFilter === c}
                  onClick={() => setCategoryFilter(categoryFilter === c ? null : c)}
                  label={
                    <span className="inline-flex items-center gap-1">
                      <Icon className={`h-3 w-3 ${m.tone}`} />
                      {m.label}
                      {n > 0 && <CounterPill n={n} />}
                    </span>
                  }
                />
              );
            })}
          </div>
        )}
      </header>

      {/* Body */}
      {lapsed ? (
        <AuthLapseEmpty />
      ) : (
        <>
          <FriendRequestsCard />
          {isLoading ? (
            <NotificationListSkeleton />
          ) : filtered.length === 0 ? (
            <EmptyState
              onRefresh={() => refetch()}
              isRefetching={isRefetching}
              searching={!!search}
            />
          ) : (

        <div className="px-3 pt-3 space-y-6">
          {grouped.map(([bucket, items]) => (
            <section key={bucket}>
              <div className="px-2 pb-2 text-[10px] uppercase tracking-[0.22em] text-emerald-300/40">
                {bucket}
              </div>
              <ul className="space-y-2">
                <AnimatePresence initial={false}>
                  {items.map((row, i) => (
                    <NotificationRow
                      key={row.id}
                      row={row}
                      index={i}
                      onOpen={() => openRow(row)}
                      onMarkRead={() => !row.read_at && markMut.mutate(row.id)}
                      onQuiet={() => row.category && applyQuiet(row.category)}
                    />
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          ))}

          {/* Infinite scroll sentinel */}
          <div ref={sentinelRef} className="h-12 flex items-center justify-center">
            {isFetchingNextPage ? (
              <div className="text-[11px] uppercase tracking-[0.2em] text-emerald-300/50">
                Loading more…
              </div>
            ) : hasNextPage ? (
              <button
                onClick={() => fetchNextPage()}
                className="text-[11px] uppercase tracking-[0.2em] text-emerald-300/60 hover:text-emerald-100"
              >
                Load more
              </button>
            ) : (
              <div className="text-[10px] uppercase tracking-[0.22em] text-emerald-300/30">
                · end ·
              </div>
            )}
          </div>

          {/* Footer actions */}
          <div className="pt-2 flex flex-wrap gap-2 justify-center text-xs">
            <button
              onClick={() => applyQuiet("all")}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-black/30 px-3 py-1.5 text-emerald-200/70 hover:bg-black/50"
            >
              <VolumeX className="h-3 w-3" /> Quiet everything (Minimal mode)
            </button>
            <Link
              to={"/settings/notifications" as any}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-black/30 px-3 py-1.5 text-emerald-200/70 hover:bg-black/50"
            >
              <Inbox className="h-3 w-3" /> Notification settings
            </Link>
          </div>
          </div>
          )}
        </>
      )}
    </div>

  );
}

function CounterPill({ n }: { n: number }) {
  return (
    <span className="ml-0.5 rounded-full bg-emerald-400/20 px-1.5 text-[9px] font-bold text-emerald-100">
      {n > 99 ? "99+" : n}
    </span>
  );
}

function FilterChip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={
        "shrink-0 rounded-full border px-3 py-1 text-xs transition " +
        (active
          ? "bg-emerald-400/20 border-emerald-400/50 text-emerald-50"
          : "bg-black/20 border-emerald-500/15 text-emerald-200/60 hover:border-emerald-400/30")
      }
    >
      {label}
    </button>
  );
}

const SWIPE_THRESHOLD = 80;

function NotificationRow({
  row,
  index,
  onOpen,
  onMarkRead,
  onQuiet,
}: {
  row: NotifFeedRow;
  index: number;
  onOpen: () => void;
  onMarkRead: () => void;
  onQuiet: () => void;
}) {
  const m = metaFor(row.category);
  const Icon = m.icon;
  const unread = !row.read_at;
  const canQuiet =
    row.category && row.category !== "security" && row.category !== "admin_broadcast";

  const onDragEnd = (_e: any, info: PanInfo) => {
    if (info.offset.x > SWIPE_THRESHOLD && unread) {
      onMarkRead();
    } else if (info.offset.x < -SWIPE_THRESHOLD && canQuiet) {
      onQuiet();
    }
  };

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.02, 0.2) }}
      className="relative"
    >
      {/* Swipe action backgrounds */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-between rounded-xl overflow-hidden">
        <div className="h-full flex items-center pl-4 text-emerald-200/90 bg-gradient-to-r from-emerald-500/30 to-transparent w-1/2">
          <Check className="h-4 w-4" />
          <span className="ml-2 text-[11px] uppercase tracking-[0.18em]">Mark read</span>
        </div>
        <div className="h-full flex items-center justify-end pr-4 text-rose-100/90 bg-gradient-to-l from-rose-500/30 to-transparent w-1/2">
          <span className="mr-2 text-[11px] uppercase tracking-[0.18em]">Quiet</span>
          <VolumeX className="h-4 w-4" />
        </div>
      </div>

      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.35}
        onDragEnd={onDragEnd}
        whileTap={{ cursor: "grabbing" }}
        className={
          "group relative rounded-xl border bg-[#04110d]/90 backdrop-blur px-3 py-3 flex gap-3 cursor-pointer transition touch-pan-y " +
          (unread
            ? "border-emerald-400/30 shadow-[0_0_20px_-12px_rgba(16,185,129,0.6)]"
            : "border-emerald-500/10 hover:border-emerald-400/20")
        }
        onClick={onOpen}
      >
        {unread && (
          <span className="absolute -left-1 top-1/2 -translate-y-1/2 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
        )}
        <div
          className={
            "shrink-0 h-10 w-10 rounded-lg grid place-items-center bg-black/40 ring-1 " +
            m.ring
          }
        >
          <Icon className={`h-5 w-5 ${m.tone}`} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-2">
            <div className={"text-sm font-medium truncate " + (unread ? "text-emerald-50" : "text-emerald-100/80")}>
              {row.title}
            </div>
            <div className="ml-auto shrink-0 text-[10px] uppercase tracking-wider text-emerald-300/40">
              {relTime(row.created_at)}
            </div>
          </div>
          {row.body && (
            <div className="text-sm text-emerald-100/60 mt-0.5 line-clamp-2">{row.body}</div>
          )}
          <div className="mt-1.5 flex items-center gap-2">
            <span className={"text-[10px] uppercase tracking-wider " + m.tone}>{m.label}</span>
            {row.email_idempotency_key && (
              <span
                title={`Email reference · ${row.email_idempotency_key.slice(-12)}`}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-emerald-200/70"
              >
                <Mail className="h-2.5 w-2.5" /> Email sent
              </span>
            )}
            <div className="ml-auto flex items-center gap-3 opacity-0 group-hover:opacity-100 transition">
              {unread && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onMarkRead();
                  }}
                  className="text-[10px] text-emerald-200/60 hover:text-emerald-100 inline-flex items-center gap-1"
                >
                  <Check className="h-3 w-3" /> Read
                </button>
              )}
              {canQuiet && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuiet();
                  }}
                  className="text-[10px] text-emerald-200/50 hover:text-emerald-100 inline-flex items-center gap-1"
                >
                  <VolumeX className="h-3 w-3" /> Quiet
                </button>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </motion.li>
  );
}

function EmptyState({
  onRefresh,
  isRefetching,
  searching,
}: {
  onRefresh: () => void;
  isRefetching: boolean;
  searching?: boolean;
}) {
  return (
    <div className="mt-20 flex flex-col items-center gap-4 px-6 text-center">
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.4 }}
        className="relative grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-emerald-500/10 to-amber-400/5 ring-1 ring-emerald-400/20"
      >
        <BellOff className="h-8 w-8 text-emerald-300/70" />
        <span className="absolute inset-0 rounded-full ring-1 ring-emerald-400/10 animate-ping" />
      </motion.div>
      <h2 className="font-display text-lg font-semibold text-emerald-50">
        {searching ? "No matches" : "You're all caught up"}
      </h2>
      <p className="max-w-xs text-sm text-emerald-200/50">
        {searching
          ? "Try different keywords or clear filters to see everything."
          : "Smart reminders, host updates, MVP awards, and announcements land here — quietly, when they matter."}
      </p>
      <button
        onClick={onRefresh}
        disabled={isRefetching}
        className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-xs font-medium uppercase tracking-[0.18em] text-emerald-100 disabled:opacity-50"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? "animate-spin" : ""}`} />
        Refresh
      </button>
    </div>
  );
}
