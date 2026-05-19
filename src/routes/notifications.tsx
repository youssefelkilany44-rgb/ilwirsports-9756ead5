import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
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

function NotificationsPage() {
  const qc = useQueryClient();
  const lapsed = useIsAuthLapsed();
  const navigate = useNavigate();

  const listFn = useServerFn(listMyNotifications);
  const markFn = useServerFn(markNotificationRead);
  const markAllFn = useServerFn(markAllNotificationsRead);
  const quietFn = useServerFn(quietCategory);

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ["my-notifications"],
    queryFn: () => listFn(),
    enabled: !lapsed,
    refetchOnWindowFocus: true,
  });

  const [filter, setFilter] = useState<string | "unread" | "all">("all");

  const filtered = useMemo<NotifFeedRow[]>(() => {
    const rows = data?.rows ?? [];
    if (filter === "all") return rows;
    if (filter === "unread") return rows.filter((r) => !r.read_at);
    return rows.filter((r) => r.category === filter);
  }, [data, filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, NotifFeedRow[]>();
    for (const r of filtered) {
      const k = dayBucket(r.created_at);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return [...map.entries()];
  }, [filtered]);

  const markMut = useMutation({
    mutationFn: (id: string) => markFn({ data: { id } }),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ["my-notifications"] });
      const prev = qc.getQueryData<{ rows: NotifFeedRow[]; unread: number }>(["my-notifications"]);
      if (prev) {
        const next = {
          unread: Math.max(0, prev.unread - 1),
          rows: prev.rows.map((r) => (r.id === id ? { ...r, read_at: new Date().toISOString() } : r)),
        };
        qc.setQueryData(["my-notifications"], next);
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["my-notifications"], ctx.prev);
    },
  });

  const markAllMut = useMutation({
    mutationFn: () => markAllFn(),
    onSuccess: () => {
      toast.success("All caught up");
      qc.invalidateQueries({ queryKey: ["my-notifications"] });
    },
  });

  const quietMut = useMutation({
    mutationFn: (cat: string) => quietFn({ data: { category: cat as any, on: true } }),
    onSuccess: (_r, cat) => toast.success(`Quieted ${cat === "all" ? "everything" : cat}`),
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const openRow = (row: NotifFeedRow) => {
    if (!row.read_at) markMut.mutate(row.id);
    if (row.link) {
      if (row.link.startsWith("/")) navigate({ to: row.link as any });
      else window.open(row.link, "_blank", "noopener");
    }
  };

  const unread = data?.unread ?? 0;
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const r of data?.rows ?? []) if (r.category) set.add(r.category);
    return [...set];
  }, [data]);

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
            onClick={() => refetch()}
            className="p-2 text-emerald-200/60 hover:text-emerald-100"
            aria-label="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${isRefetching ? "animate-spin" : ""}`} />
          </button>
          {unread > 0 && (
            <button
              onClick={() => markAllMut.mutate()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-400/20"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all
            </button>
          )}
        </div>
        {/* Filter rail */}
        <div className="px-3 pb-3 flex gap-1.5 overflow-x-auto scrollbar-hide">
          <FilterChip active={filter === "all"} onClick={() => setFilter("all")} label="All" />
          <FilterChip active={filter === "unread"} onClick={() => setFilter("unread")} label={`Unread ${unread > 0 ? `· ${unread}` : ""}`} />
          {categories.map((c) => {
            const m = metaFor(c);
            const Icon = m.icon;
            return (
              <FilterChip
                key={c}
                active={filter === c}
                onClick={() => setFilter(c)}
                label={
                  <span className="inline-flex items-center gap-1">
                    <Icon className={`h-3 w-3 ${m.tone}`} />
                    {m.label}
                  </span>
                }
              />
            );
          })}
        </div>
      </header>

      {/* Body */}
      {lapsed ? (
        <AuthLapseEmpty />
      ) : isLoading ? (
        <NotificationListSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState onRefresh={() => refetch()} isRefetching={isRefetching} />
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
                      onQuiet={() => row.category && quietMut.mutate(row.category)}
                    />
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          ))}

          {/* Footer actions */}
          <div className="pt-4 flex flex-wrap gap-2 justify-center text-xs">
            <button
              onClick={() => quietMut.mutate("all")}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-black/30 px-3 py-1.5 text-emerald-200/70 hover:bg-black/50"
            >
              <VolumeX className="h-3 w-3" /> Quiet everything (Minimal mode)
            </button>
            <Link
              to={"/settings" as any}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-black/30 px-3 py-1.5 text-emerald-200/70 hover:bg-black/50"
            >
              <Inbox className="h-3 w-3" /> Notification settings
            </Link>
          </div>
        </div>
      )}
    </div>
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

function NotificationRow({
  row,
  index,
  onOpen,
  onQuiet,
}: {
  row: NotifFeedRow;
  index: number;
  onOpen: () => void;
  onQuiet: () => void;
}) {
  const m = metaFor(row.category);
  const Icon = m.icon;
  const unread = !row.read_at;
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.02, 0.2) }}
    >
      <div
        className={
          "group relative rounded-xl border bg-[#04110d]/70 backdrop-blur px-3 py-3 flex gap-3 cursor-pointer transition " +
          (unread
            ? "border-emerald-400/30 shadow-[0_0_20px_-12px_rgba(16,185,129,0.6)]"
            : "border-emerald-500/10 hover:border-emerald-400/20")
        }
        onClick={onOpen}
      >
        {/* Unread dot */}
        {unread && (
          <span className="absolute -left-1 top-1/2 -translate-y-1/2 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
        )}
        {/* Icon plate */}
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
            {row.category && row.category !== "security" && row.category !== "admin_broadcast" && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onQuiet();
                }}
                className="ml-auto opacity-0 group-hover:opacity-100 transition text-[10px] text-emerald-200/50 hover:text-emerald-100 inline-flex items-center gap-1"
              >
                <VolumeX className="h-3 w-3" /> Quiet
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.li>
  );
}

function EmptyState({ onRefresh, isRefetching }: { onRefresh: () => void; isRefetching: boolean }) {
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
      <h2 className="font-display text-lg font-semibold text-emerald-50">You're all caught up</h2>
      <p className="max-w-xs text-sm text-emerald-200/50">
        Smart reminders, host updates, MVP awards, and announcements land here — quietly, when they matter.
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
