import { createFileRoute, redirect, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Users,
  Sparkles,
  Compass,
  Clock,
  Crown,
  Mail,
  CheckCircle2,
  Archive,
  Flame,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { listMySessionsGrouped } from "@/lib/sessions-mine.functions";
import { useSessionMotivations } from "@/hooks/use-session-motivations";
import { EmptyState } from "@/components/ui/empty-state";

const TABS = [
  { id: "active", label: "Active", icon: Flame },
  { id: "upcoming", label: "Upcoming", icon: Clock },
  { id: "hosting", label: "Hosting", icon: Crown },
  { id: "invited", label: "Invited", icon: Mail },
  { id: "pending", label: "Pending", icon: Sparkles },
  { id: "completed", label: "Completed", icon: CheckCircle2 },
  { id: "nearby", label: "Nearby", icon: Compass },
  { id: "archived", label: "Archived", icon: Archive },
] as const;
type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/sessions/mine")({
  validateSearch: (s: Record<string, unknown>) => ({
    tab: typeof s.tab === "string" ? (s.tab as TabId) : undefined,
    highlight: typeof s.highlight === "string" ? s.highlight : undefined,
  }),
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Your Sessions — ILWIR" }] }),
  component: MySessionsPage,
});

function MySessionsPage() {
  const { tab, highlight } = Route.useSearch();
  const navigate = useNavigate();
  const [active, setActive] = useState<TabId>(tab ?? "active");
  const fn = useServerFn(listMySessionsGrouped);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["my-sessions"],
    queryFn: () => fn({ data: {} }),
    refetchInterval: 30_000,
  });

  const list = useMemo(() => {
    if (!data) return [];
    if (active === "nearby") return [];
    return ((data as any)[active] ?? []) as any[];
  }, [data, active]);

  // ───── AI motivational labels for the visible cards
  const motivationInputs = useMemo(
    () =>
      list.slice(0, 24).map((s: any) => ({
        id: s.id,
        title: s.title,
        sport: s.sports?.name ?? s.sport_name ?? null,
        start_at: s.start_at,
        capacity: s.capacity,
        is_host: !!s._hosting,
        status: s.status,
      })),
    [list],
  );
  const { data: motivationData } = useSessionMotivations(motivationInputs);
  const labels = (motivationData?.labels ?? {}) as Record<string, string>;

  // ───── Realtime: refresh hub on payment approval / venue confirmation
  useEffect(() => {
    let userId: string | null = null;
    let ch: ReturnType<typeof supabase.channel> | null = null;
    supabase.auth.getUser().then(({ data: u }) => {
      userId = u.user?.id ?? null;
      if (!userId) return;
      ch = supabase
        .channel(`my-sessions-${userId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "participant_payments", filter: `user_id=eq.${userId}` },
          () => qc.invalidateQueries({ queryKey: ["my-sessions"] }),
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "session_participants", filter: `user_id=eq.${userId}` },
          () => qc.invalidateQueries({ queryKey: ["my-sessions"] }),
        )
        .subscribe();
    });
    return () => {
      if (ch) supabase.removeChannel(ch);
    };
  }, [qc]);


  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+2rem)]">
      {/* Cinematic header */}
      <header className="relative overflow-hidden border-b border-border bg-gradient-onyx px-5 pb-6 pt-5">
        <div
          aria-hidden
          className="absolute inset-0 opacity-60"
          style={{
            background:
              "radial-gradient(60% 80% at 100% -20%, oklch(0.62 0.16 160 / 0.35), transparent 70%), radial-gradient(40% 60% at 0% 110%, oklch(0.78 0.13 80 / 0.25), transparent 70%)",
          }}
        />
        <div className="relative flex items-center gap-3">
          <Link
            to="/sessions"
            className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">
              Your sessions
            </p>
            <h1 className="font-display text-2xl font-black text-pearl">
              The squad is waiting
            </h1>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="sticky top-0 z-10 -mx-px border-b border-border bg-background/85 backdrop-blur-xl">
        <div className="hide-scrollbar flex gap-1 overflow-x-auto px-4 py-3">
          {TABS.map((t) => {
            const Icon = t.icon;
            const isActive = active === t.id;
            const count =
              t.id === "nearby" ? null : ((data as any)?.[t.id] ?? []).length;
            return (
              <button
                key={t.id}
                onClick={() => {
                  if (t.id === "nearby") {
                    navigate({ to: "/sessions" });
                    return;
                  }
                  setActive(t.id);
                  navigate({
                    to: "/sessions/mine",
                    search: { tab: t.id },
                    replace: true,
                  });
                }}
                className={`relative flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.2em] transition-colors ${
                  isActive
                    ? "text-onyx"
                    : "border border-border bg-card text-mist hover:text-pearl"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="tab-pill"
                    className="absolute inset-0 rounded-full bg-gradient-emerald shadow-emerald-soft"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                )}
                <span className="relative flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                  {count !== null && count > 0 && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 text-[9px] ${
                        isActive ? "bg-onyx/20 text-onyx" : "bg-emerald-core/20 text-emerald-glow"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <section className="px-5 pt-5">
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-3xl border border-border bg-card"
              />
            ))}
          </div>
        ) : list.length === 0 ? (
          <EmptyTab id={active} />
        ) : (
          <AnimatePresence mode="popLayout">
            <div className="space-y-3">
              {list.map((s, i) => (
                <motion.div
                  key={s.id}
                  layout
                  initial={
                    highlight === s.id
                      ? { opacity: 0, scale: 0.92, y: 24 }
                      : { opacity: 0, y: 14 }
                  }
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{
                    delay: Math.min(i * 0.04, 0.2),
                    type: "spring",
                    stiffness: 280,
                    damping: 26,
                  }}
                >
                  <SessionHubCard
                    session={s}
                    highlight={highlight === s.id}
                    bucket={active}
                    motivational={labels[s.id]}
                  />
                </motion.div>
              ))}
            </div>
          </AnimatePresence>
        )}
      </section>
    </div>
  );
}

function SessionHubCard({
  session: s,
  highlight,
  bucket,
  motivational: motivationalProp,
}: {
  session: any;
  highlight?: boolean;
  bucket: TabId;
  motivational?: string;
}) {
  const start = new Date(s.start_at);
  const sportName = s.sports?.name ?? s.sport_name ?? "Sport";
  const isFutsal = sportName.toLowerCase() === "futsal";
  const accent = isFutsal ? "oklch(0.7 0.16 220)" : "oklch(0.62 0.16 160)";
  const motivationalLabels = [
    "Strong Brotherhood Energy Tonight",
    "Your Skill Match is Excellent",
    "Host Has 98% Attendance Trust",
    "Squad Almost Complete",
  ];
  const motivational =
    motivationalProp ??
    motivationalLabels[Math.abs(hash(s.id)) % motivationalLabels.length];


  return (
    <Link
      to="/sessions/$sessionId"
      params={{ sessionId: s.id }}
      className="block"
    >
      <motion.div
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.99 }}
        className="relative overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-5 shadow-elegant"
      >
        <div
          aria-hidden
          className="absolute inset-0 opacity-50"
          style={{
            background: `radial-gradient(80% 60% at 0% 0%, ${accent}33, transparent 70%)`,
          }}
        />
        {highlight && (
          <motion.div
            aria-hidden
            className="absolute inset-0 rounded-3xl"
            initial={{ opacity: 0.8 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 2.2, ease: "easeOut" }}
            style={{
              background: `radial-gradient(80% 80% at 50% 50%, ${accent}55, transparent 70%)`,
            }}
          />
        )}

        <div className="relative flex items-start gap-3">
          <div
            className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-onyx"
            style={{ background: `linear-gradient(135deg, ${accent}, oklch(0.85 0.14 80))` }}
          >
            <span className="font-display text-base font-black">
              {sportName[0]?.toUpperCase()}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em]"
                style={{ background: `${accent}26`, color: accent }}
              >
                {sportName}
              </span>
              {bucket === "active" && (
                <span className="flex items-center gap-1 rounded-full bg-emerald-core/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                  <motion.span
                    className="h-1.5 w-1.5 rounded-full bg-emerald-glow"
                    animate={{ opacity: [1, 0.3, 1] }}
                    transition={{ duration: 1.6, repeat: Infinity }}
                  />
                  Live
                </span>
              )}
              {(s as any)._hosting && (
                <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-gold">
                  Host
                </span>
              )}
              {s.status === "cancelled" && (
                <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-destructive">
                  Cancelled
                </span>
              )}
            </div>
            <h3 className="mt-1.5 font-display text-base font-bold leading-tight text-pearl">
              {s.title}
            </h3>
            <div className="mt-2 space-y-1 text-[11px] text-mist">
              <p className="flex items-center gap-1.5">
                <Calendar className="h-3 w-3 text-emerald-core" />
                {start.toLocaleString(undefined, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </p>
              <p className="flex items-center gap-1.5 truncate">
                <MapPin className="h-3 w-3 text-emerald-core" />
                {s.venue_name ?? s.venue_address ?? "Venue TBD"}
              </p>
              <p className="flex items-center gap-1.5">
                <Users className="h-3 w-3 text-emerald-core" />
                {s.capacity} slots
              </p>
            </div>
            <p className="mt-2.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold">
              <Sparkles className="h-3 w-3" />
              {motivational}
            </p>
          </div>
        </div>
      </motion.div>
    </Link>
  );
}

function EmptyTab({ id }: { id: TabId }) {
  const map: Record<TabId, { title: string; sub: string }> = {
    active: {
      title: "Nothing live right now",
      sub: "Sessions show up here when kick-off is within four hours.",
    },
    upcoming: { title: "No upcoming sessions", sub: "Browse the feed to find one to join." },
    hosting: { title: "You're not hosting yet", sub: "Tap + to spin up your first session." },
    invited: { title: "No invites in your inbox", sub: "Hosts can DM you a private invite link." },
    pending: { title: "No pending requests", sub: "Requests to join private sessions show up here." },
    completed: { title: "No completed sessions yet", sub: "Your highlights & XP land here after kick-off." },
    nearby: { title: "Browse nearby", sub: "Open the main Sessions tab to see live games near you." },
    archived: { title: "Nothing archived", sub: "Cancelled sessions are stored here." },
  };
  const c = map[id];
  return (
    <EmptyState title={c.title} description={c.sub} icon={Sparkles} />
  );
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h << 5) - h + s.charCodeAt(i);
  return h;
}
