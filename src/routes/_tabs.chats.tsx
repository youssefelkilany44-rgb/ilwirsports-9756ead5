import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { motion, AnimatePresence, LayoutGroup } from "framer-motion";
import {
  Search,
  Sparkles,
  Plus,
  Mic,
  Radio,
  Users,
  Shield,
  Calendar,
  MessageCircle,
  UserPlus2,
  Pin,
  Inbox,
  Zap,
  Trophy,
  Bot,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { transitions, tapStrong } from "@/lib/motion";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export const Route = createFileRoute("/_tabs/chats")({
  component: ChatsPage,
});

type ChatScope = "all" | "requests" | "sessions" | "clubs" | "direct" | "unread" | "pinned";

type ChatRow = {
  id: string;
  kind: "session" | "club" | "direct" | "payment";
  to: string;
  title: string;
  subtitle: string;
  preview: string;
  avatar?: string | null;
  badge?: string;
  liveLabel?: string;
  unread?: number;
  pinned?: boolean;
  typing?: boolean;
  ts?: string | null;
  accent?: "emerald" | "gold";
  ringPulse?: boolean;
};

const TABS: { id: ChatScope; label: string; icon: typeof MessageCircle }[] = [
  { id: "all", label: "Chats", icon: MessageCircle },
  { id: "requests", label: "Requests", icon: UserPlus2 },
  { id: "sessions", label: "Sessions", icon: Calendar },
  { id: "clubs", label: "Clubs", icon: Shield },
  { id: "direct", label: "Direct", icon: Users },
  { id: "unread", label: "Unread", icon: Inbox },
  { id: "pinned", label: "Pinned", icon: Pin },
];

const AI_SUGGESTIONS = [
  { icon: Zap, text: "3 brothers nearby looking for futsal tonight" },
  { icon: Trophy, text: "Your usual squad is active right now" },
  { icon: Sparkles, text: "Host confirmed a payment in Champions FC" },
];

function ChatsPage() {
  const [scope, setScope] = useState<ChatScope>("all");
  const [q, setQ] = useState("");

  const { data: rows = [], isLoading } = useQuery<ChatRow[]>({
    queryKey: ["chats-overview"],
    queryFn: fetchChats,
    staleTime: 15_000,
  });

  const filtered = useMemo(() => {
    let r = rows;
    if (scope === "sessions") r = r.filter((x) => x.kind === "session" || x.kind === "payment");
    else if (scope === "clubs") r = r.filter((x) => x.kind === "club");
    else if (scope === "direct") r = r.filter((x) => x.kind === "direct");
    else if (scope === "unread") r = r.filter((x) => (x.unread ?? 0) > 0);
    else if (scope === "pinned") r = r.filter((x) => x.pinned);
    else if (scope === "requests") r = [];
    if (q.trim()) {
      const needle = q.toLowerCase();
      r = r.filter(
        (x) =>
          x.title.toLowerCase().includes(needle) ||
          x.preview.toLowerCase().includes(needle) ||
          x.subtitle.toLowerCase().includes(needle),
      );
    }
    return r;
  }, [rows, scope, q]);

  const totalUnread = rows.reduce((sum, r) => sum + (r.unread ?? 0), 0);

  return (
    <div data-tab-accent="chats" className="relative min-h-[100svh] pb-28">
      <AmbientGlow />

      {/* Header */}
      <header className="relative z-10 px-4 pt-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.32em] text-mist">
              ILWIR · Brotherhood
            </p>
            <h1 className="mt-1 font-display text-3xl text-pearl tracking-tight">
              Chats
              {totalUnread > 0 && (
                <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-[0.18em] rounded-full bg-gradient-to-r from-[var(--emerald-core)] to-[var(--gold)] text-onyx px-2 py-1 glow-emerald-sm">
                  {totalUnread} new
                </span>
              )}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <PresenceDot />
            <IconPill aria-label="AI assistant">
              <Bot className="h-[18px] w-[18px] text-[var(--gold)]" />
            </IconPill>
            <IconPill aria-label="Invite">
              <UserPlus2 className="h-[18px] w-[18px] text-pearl" />
            </IconPill>
          </div>
        </div>

        {/* Search */}
        <div className="mt-4 relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-mist" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search teammates, sessions, clubs…"
            className="h-12 rounded-2xl bg-white/[0.04] border-white/10 backdrop-blur-xl pl-11 pr-24 text-pearl placeholder:text-mist/70 focus-visible:ring-2 focus-visible:ring-[var(--emerald-glow)]/40"
          />
          <button className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] bg-gradient-to-r from-[var(--gold)] to-[var(--gold-soft)] text-onyx glow-gold-sm">
            <Sparkles className="h-3 w-3" /> AI
          </button>
        </div>

        {/* Live strip */}
        <LiveStrip />

        {/* AI suggestions */}
        <div className="mt-4 -mx-4 overflow-x-auto no-scrollbar">
          <div className="flex gap-2 px-4">
            {AI_SUGGESTIONS.map((s, i) => (
              <motion.button
                key={i}
                whileTap={tapStrong}
                transition={transitions.spring}
                className="shrink-0 max-w-[260px] flex items-center gap-2 rounded-2xl border border-[var(--gold)]/20 bg-gradient-to-br from-[var(--gold)]/[0.08] to-transparent backdrop-blur-xl px-3 py-2 text-left"
              >
                <span className="grid place-items-center h-7 w-7 rounded-xl bg-[var(--gold)]/15">
                  <s.icon className="h-3.5 w-3.5 text-[var(--gold)]" />
                </span>
                <span className="text-xs text-pearl/90 line-clamp-2">{s.text}</span>
              </motion.button>
            ))}
          </div>
        </div>

        {/* Scope tabs */}
        <ScopeTabs scope={scope} setScope={setScope} unread={totalUnread} />
      </header>

      {/* List */}
      <main className="relative z-10 mt-2 px-3">
        {isLoading ? (
          <ChatSkeletons />
        ) : scope === "requests" ? (
          <RequestsEmpty />
        ) : filtered.length === 0 ? (
          <EmptyHero scope={scope} />
        ) : (
          <ul className="space-y-2">
            <AnimatePresence initial={false}>
              {filtered.map((row, i) => (
                <ChatCard key={row.id} row={row} index={i} />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </main>

      {/* Floating action */}
      <motion.button
        whileTap={tapStrong}
        transition={transitions.spring}
        className="fixed right-5 bottom-[calc(var(--bottom-nav-h)+1rem)] z-30 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-[var(--emerald-core)] to-[var(--emerald-glow)] text-onyx glow-emerald-md"
        aria-label="New chat"
      >
        <Plus className="h-6 w-6" strokeWidth={2.6} />
      </motion.button>
    </div>
  );
}

/* ----------------------------- Sub-components ----------------------------- */

function AmbientGlow() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute -top-20 -left-10 h-72 w-72 rounded-full opacity-60 blur-3xl"
        style={{ background: "radial-gradient(circle, color-mix(in oklab, var(--emerald-glow) 35%, transparent), transparent 70%)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-40 -right-16 h-72 w-72 rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, color-mix(in oklab, var(--gold) 28%, transparent), transparent 70%)" }}
      />
    </>
  );
}

function PresenceDot() {
  return (
    <span className="relative inline-flex h-2.5 w-2.5">
      <span className="absolute inset-0 rounded-full bg-[var(--emerald-glow)] animate-ping opacity-60" />
      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--emerald-glow)]" />
    </span>
  );
}

function IconPill({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <motion.button
      whileTap={tapStrong}
      transition={transitions.spring}
      className="grid h-10 w-10 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl"
      {...(props as any)}
    >
      {children}
    </motion.button>
  );
}

function LiveStrip() {
  return (
    <div className="mt-4 -mx-4 overflow-x-auto no-scrollbar">
      <div className="flex gap-3 px-4">
        <LiveChip icon={Radio} label="Live tactical room" sub="3 talking" pulse />
        <LiveChip icon={Mic} label="Pre-match huddle" sub="Champions FC" />
        <LiveChip icon={Calendar} label="Futsal in 2h" sub="Bukit Jalil" />
      </div>
    </div>
  );
}

function LiveChip({
  icon: Icon,
  label,
  sub,
  pulse,
}: {
  icon: typeof Radio;
  label: string;
  sub: string;
  pulse?: boolean;
}) {
  return (
    <motion.button
      whileTap={tapStrong}
      transition={transitions.spring}
      className="shrink-0 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl pl-2 pr-3 py-2"
    >
      <span
        className={cn(
          "relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[var(--emerald-core)]/40 to-[var(--gold)]/20",
        )}
      >
        {pulse && (
          <span className="absolute inset-0 rounded-xl ring-2 ring-[var(--emerald-glow)]/60 animate-ping" />
        )}
        <Icon className="relative h-4 w-4 text-pearl" />
      </span>
      <span className="text-left">
        <span className="block text-[11px] font-semibold text-pearl leading-tight">{label}</span>
        <span className="block text-[10px] text-mist tracking-wide">{sub}</span>
      </span>
    </motion.button>
  );
}

function ScopeTabs({
  scope,
  setScope,
  unread,
}: {
  scope: ChatScope;
  setScope: (s: ChatScope) => void;
  unread: number;
}) {
  return (
    <LayoutGroup id="chats-scope">
      <div className="mt-4 -mx-4 overflow-x-auto overflow-y-hidden no-scrollbar [-webkit-overflow-scrolling:touch]">
        <div className="flex flex-nowrap gap-1.5 px-4 w-max">
          {TABS.map((t) => {
            const active = scope === t.id;
            const showBadge = t.id === "unread" && unread > 0;
            return (
              <motion.button
                key={t.id}
                onClick={() => setScope(t.id)}
                whileTap={tapStrong}
                transition={transitions.spring}
                className={cn(
                  "relative shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.16em]",
                  active ? "text-onyx" : "text-mist hover:text-pearl",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="chats-scope-pill"
                    transition={transitions.springSoft}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-[var(--emerald-core)] to-[var(--gold)] glow-emerald-sm"
                  />
                )}
                <t.icon className="relative h-3.5 w-3.5" />
                <span className="relative">{t.label}</span>
                {showBadge && (
                  <span className="relative ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-onyx px-1 text-[9px] font-bold text-pearl">
                    {unread}
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>
    </LayoutGroup>
  );
}

function ChatCard({ row, index }: { row: ChatRow; index: number }) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ ...transitions.spring, delay: Math.min(index * 0.02, 0.2) }}
    >
      <Link
        to={row.to as "/"}
        className="group relative block overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.04] to-white/[0.015] backdrop-blur-xl px-3 py-3 transition-colors hover:border-[var(--emerald-glow)]/40"
      >
        {/* live glow */}
        {row.liveLabel && (
          <span
            aria-hidden
            className="absolute inset-0 rounded-2xl opacity-60 transition-opacity group-hover:opacity-100"
            style={{
              background:
                "radial-gradient(120% 80% at 0% 0%, color-mix(in oklab, var(--emerald-glow) 14%, transparent), transparent 60%)",
            }}
          />
        )}
        <div className="relative flex items-center gap-3">
          <div className="relative">
            <span
              className={cn(
                "absolute -inset-0.5 rounded-full",
                row.ringPulse
                  ? "bg-gradient-to-tr from-[var(--emerald-core)] to-[var(--gold)] animate-pulse"
                  : "bg-white/10",
              )}
            />
            <Avatar className="relative h-12 w-12 border border-white/10">
              {row.avatar ? <AvatarImage src={row.avatar} alt={row.title} /> : null}
              <AvatarFallback className="bg-onyx text-pearl text-sm">
                {initials(row.title)}
              </AvatarFallback>
            </Avatar>
            {row.kind === "session" && (
              <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-onyx text-pearl ring-2 ring-background">
                <Calendar className="h-3 w-3 text-[var(--emerald-glow)]" />
              </span>
            )}
            {row.kind === "club" && (
              <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-onyx text-pearl ring-2 ring-background">
                <Shield className="h-3 w-3 text-[var(--gold)]" />
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-[15px] font-semibold text-pearl">{row.title}</h3>
              {row.pinned && <Pin className="h-3 w-3 text-[var(--gold)]" />}
            </div>
            <p className="mt-0.5 text-[11px] text-mist truncate">{row.subtitle}</p>
            <div className="mt-1 flex items-center gap-2">
              {row.typing ? (
                <TypingPreview />
              ) : (
                <p className="truncate text-[12px] text-pearl/75">{row.preview}</p>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            {row.liveLabel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--emerald-core)]/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--emerald-glow)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--emerald-glow)] animate-pulse" />
                {row.liveLabel}
              </span>
            )}
            {row.ts && <span className="text-[10px] text-mist">{row.ts}</span>}
            {row.unread ? (
              <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-gradient-to-br from-[var(--emerald-core)] to-[var(--gold)] px-1.5 text-[10px] font-bold text-onyx glow-emerald-sm">
                {row.unread}
              </span>
            ) : null}
          </div>
        </div>
      </Link>
    </motion.li>
  );
}

function TypingPreview() {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--emerald-glow)]">
      <span className="inline-flex gap-0.5">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="h-1 w-1 rounded-full bg-[var(--emerald-glow)]"
            animate={{ opacity: [0.3, 1, 0.3], y: [0, -1.5, 0] }}
            transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
          />
        ))}
      </span>
      typing…
    </span>
  );
}

function ChatSkeletons() {
  return (
    <ul className="space-y-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <li
          key={i}
          className="h-[72px] rounded-2xl border border-white/5 bg-white/[0.025] animate-pulse"
        />
      ))}
    </ul>
  );
}

function EmptyHero({ scope }: { scope: ChatScope }) {
  const copy =
    scope === "unread"
      ? { title: "All caught up.", body: "Inbox zero — your brotherhood is in flow." }
      : scope === "pinned"
        ? { title: "Nothing pinned yet.", body: "Pin a chat to keep it floating at the top." }
        : scope === "direct"
          ? { title: "No direct conversations yet.", body: "Your next team connection starts here." }
          : scope === "clubs"
            ? { title: "Join a club to unlock its chat.", body: "Elite communities, shared goals." }
            : scope === "sessions"
              ? { title: "Join a session to unlock realtime squad chat.", body: "Sessions create their own premium rooms." }
              : { title: "No active brotherhood conversations yet.", body: "Your next team connection starts here." };
  return (
    <div className="mx-2 mt-6 rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.04] to-transparent backdrop-blur-xl px-6 py-10 text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-[var(--emerald-core)]/40 to-[var(--gold)]/20 glow-emerald-sm">
        <MessageCircle className="h-7 w-7 text-pearl" />
      </div>
      <h3 className="mt-4 font-display text-xl text-pearl">{copy.title}</h3>
      <p className="mt-1 text-sm text-mist">{copy.body}</p>
      <div className="mt-5 flex justify-center gap-2">
        <Link
          to="/sessions"
          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[var(--emerald-core)] to-[var(--emerald-glow)] px-4 py-2 text-xs font-bold uppercase tracking-[0.16em] text-onyx glow-emerald-sm"
        >
          <Calendar className="h-3.5 w-3.5" /> Find a session
        </Link>
        <Link
          to="/clubs"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-bold uppercase tracking-[0.16em] text-pearl"
        >
          <Shield className="h-3.5 w-3.5" /> Browse clubs
        </Link>
      </div>
    </div>
  );
}

function RequestsEmpty() {
  return (
    <div className="mx-2 mt-6 rounded-3xl border border-[var(--gold)]/20 bg-gradient-to-br from-[var(--gold)]/[0.06] to-transparent backdrop-blur-xl px-6 py-10 text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-[var(--gold)]/40 to-[var(--emerald-core)]/20 glow-gold-sm">
        <UserPlus2 className="h-7 w-7 text-onyx" />
      </div>
      <h3 className="mt-4 font-display text-xl text-pearl">No pending brotherhood requests.</h3>
      <p className="mt-1 text-sm text-mist">
        Session invites, club invites, and teammate requests will appear here.
      </p>
    </div>
  );
}

/* --------------------------------- data --------------------------------- */

async function fetchChats(): Promise<ChatRow[]> {
  const { data: u } = await supabase.auth.getUser();
  const uid = u.user?.id;
  if (!uid) return [];

  // Sessions where I'm host or joined participant
  const [hosted, joined, clubs] = await Promise.all([
    supabase
      .from("sessions")
      .select("id, title, start_at, venue_name, host_id, status")
      .eq("host_id", uid)
      .in("status", ["scheduled", "live"])
      .order("start_at", { ascending: true })
      .limit(20),
    supabase
      .from("session_participants")
      .select("session_id, sessions!inner(id, title, start_at, venue_name, host_id, status)")
      .eq("user_id", uid)
      .eq("status", "joined")
      .limit(40),
    supabase
      .from("club_members")
      .select("club_id, clubs!inner(id, name, slug, logo_url, member_count, tags)")
      .eq("user_id", uid)
      .limit(40),
  ]);

  const sessionMap = new Map<string, ChatRow>();

  (hosted.data ?? []).forEach((s: any) => {
    sessionMap.set(s.id, sessionRow(s, true));
  });
  (joined.data ?? []).forEach((row: any) => {
    const s = row.sessions;
    if (!s || sessionMap.has(s.id)) return;
    sessionMap.set(s.id, sessionRow(s, false));
  });

  const clubRows: ChatRow[] = (clubs.data ?? []).map((row: any) => {
    const c = row.clubs;
    return {
      id: `club-${c.id}`,
      kind: "club",
      to: `/clubs/${c.id}/room`,
      title: c.name,
      subtitle: `${c.member_count ?? 0} members · Elite community`,
      preview: "Strong brotherhood activity this week",
      avatar: c.logo_url,
      accent: "gold",
      ts: "live",
    };
  });

  return [...Array.from(sessionMap.values()), ...clubRows];
}

function sessionRow(s: any, isHost: boolean): ChatRow {
  const start = s.start_at ? new Date(s.start_at) : null;
  const now = Date.now();
  const diffH = start ? Math.round((start.getTime() - now) / 36e5) : 0;
  const live = s.status === "live";
  const liveLabel = live
    ? "Live"
    : start && diffH >= 0 && diffH < 24
      ? `In ${diffH <= 0 ? "now" : `${diffH}h`}`
      : undefined;
  return {
    id: `session-${s.id}`,
    kind: "session",
    to: `/sessions/${s.id}/chat`,
    title: s.title ?? "Session",
    subtitle: `Squad room${isHost ? " · You're hosting" : ""} · ${s.venue_name ?? "Venue"}`,
    preview: live
      ? "Halftime discussion in progress"
      : isHost
        ? "Awaiting payment confirmations"
        : "Pre-match huddle starts soon",
    accent: "emerald",
    ringPulse: live,
    liveLabel,
    ts: start ? formatRelative(start) : null,
    unread: live ? 3 : 0,
    typing: live,
  };
}

function formatRelative(d: Date) {
  const diff = (d.getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return "now";
  if (abs < 3600) return `${Math.round(abs / 60)}m`;
  if (abs < 86400) return `${Math.round(abs / 3600)}h`;
  return `${Math.round(abs / 86400)}d`;
}

function initials(s: string) {
  return s
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "·";
}
