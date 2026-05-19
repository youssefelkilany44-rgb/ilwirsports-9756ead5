import * as React from "react";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  Check,
  ChevronDown,
  Footprints,
  History,
  Loader2,
  Medal,
  Plus,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/settings/sports")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Sports Identity · Settings — ILWIR" }] }),
  component: SportsIdentityPage,
});

/* =============================== Constants =============================== */

const SKILL_LEVELS = ["beginner", "intermediate", "advanced", "pro"] as const;
type SkillLevel = (typeof SKILL_LEVELS)[number];
const SKILL_LABEL: Record<SkillLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  pro: "Elite",
};

const FOOT_OPTIONS = [
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
  { value: "both", label: "Both" },
] as const;
type Foot = (typeof FOOT_OPTIONS)[number]["value"];

const POSITIONS_BY_SLUG: Record<string, string[]> = {
  football: ["GK", "RB", "CB", "LB", "CDM", "CM", "CAM", "RW", "LW", "ST"],
  futsal: ["GK", "Defender", "Winger", "Pivot"],
  basketball: ["PG", "SG", "SF", "PF", "C"],
  badminton: ["Singles", "Doubles", "Mixed"],
  volleyball: ["Setter", "Outside", "Opposite", "Middle", "Libero"],
  netball: ["GS", "GA", "WA", "C", "WD", "GD", "GK"],
  rugby: ["Prop", "Hooker", "Lock", "Flanker", "No. 8", "Scrum-half", "Fly-half", "Centre", "Wing", "Fullback"],
  tennis: ["Singles", "Doubles"],
  padel: ["Right", "Left"],
  cricket: ["Batter", "Bowler", "All-rounder", "Wicket-keeper"],
  pickleball: ["Singles", "Doubles"],
  "table-tennis": ["Singles", "Doubles"],
  "sepak-takraw": ["Tekong", "Feeder", "Striker"],
};

type SaveState = "idle" | "saving" | "saved" | "error";

/* =============================== Page shell =============================== */

function SportsIdentityPage() {
  return (
    <div className="relative min-h-dvh bg-background pb-32">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[42vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.32), transparent 70%)",
        }}
      />

      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <Link
          to="/settings"
          aria-label="Back"
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist transition hover:border-emerald-glow/50 hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Identity
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Sports Identity</h1>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-2xl space-y-4 px-5 pt-5">
        <SkillLevelsSection />
        <PositionsSection />
        <DominantFootSection />
        <ClubBadgesSection />
        <AchievementHistorySection />
        <AttendanceReputationSection />
      </main>
    </div>
  );
}

/* ============================== Shared atoms ============================== */

function SectionCard({
  icon: Icon,
  title,
  subtitle,
  save,
  rightSlot,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  save?: SaveState;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 220, damping: 26 }}
      className="relative overflow-hidden rounded-3xl border border-border bg-card/50 backdrop-blur-2xl"
      style={{
        boxShadow:
          "0 1px 0 0 oklch(1 0 0 / 0.05) inset, 0 30px 60px -40px oklch(0.42 0.12 160 / 0.35)",
      }}
    >
      <header className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border bg-card/60 text-emerald-glow">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-pearl">{title}</h2>
            <p className="mt-0.5 text-[11px] leading-snug text-mist">{subtitle}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {rightSlot}
          <SaveBadge state={save ?? "idle"} />
        </div>
      </header>
      <div className="px-5 pb-5 pt-4">{children}</div>
    </motion.section>
  );
}

function SaveBadge({ state }: { state: SaveState }) {
  return (
    <AnimatePresence mode="wait">
      {state === "saving" && (
        <motion.span
          key="saving"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-glow/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-glow"
        >
          <Loader2 className="h-3 w-3 animate-spin" /> Saving
        </motion.span>
      )}
      {state === "saved" && (
        <motion.span
          key="saved"
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.85 }}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-glow/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-glow"
        >
          <Check className="h-3 w-3" /> Saved
        </motion.span>
      )}
      {state === "error" && (
        <motion.span
          key="error"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300"
        >
          <TriangleAlert className="h-3 w-3" /> Error
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function GhostButton({
  onClick,
  children,
  disabled,
}: {
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1 rounded-full border border-border bg-card/60 px-3 py-1 text-[11px] font-semibold text-pearl transition hover:border-emerald-glow/50 hover:text-emerald-glow disabled:opacity-50"
    >
      {children}
    </motion.button>
  );
}

/* ============================== Auth helper ============================== */

function useCurrentUserId() {
  const { data } = useQuery({
    queryKey: ["auth", "uid"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
    staleTime: 5 * 60_000,
  });
  return data ?? null;
}

function useSaveState() {
  const [state, setState] = React.useState<SaveState>("idle");
  const timerRef = React.useRef<number | null>(null);
  const flash = React.useCallback((next: SaveState) => {
    setState(next);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (next === "saved" || next === "error") {
      timerRef.current = window.setTimeout(() => setState("idle"), 1800);
    }
  }, []);
  React.useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );
  return { state, flash };
}

/* ========================== 1. Skill levels ========================== */

interface SportRow {
  id: string;
  name: string;
  slug: string;
}

interface UserSportRow {
  id: string;
  sport_id: string;
  skill_level: SkillLevel;
  positions: string[] | null;
}

function useSports() {
  return useQuery<SportRow[]>({
    queryKey: ["sports", "all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sports")
        .select("id, name, slug")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 10 * 60_000,
  });
}

function useUserSports(uid: string | null) {
  return useQuery<UserSportRow[]>({
    queryKey: ["user_sports", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_sports")
        .select("id, sport_id, skill_level, positions")
        .eq("user_id", uid!);
      if (error) throw error;
      return (data ?? []) as UserSportRow[];
    },
  });
}

function SkillLevelsSection() {
  const uid = useCurrentUserId();
  const qc = useQueryClient();
  const sports = useSports();
  const userSports = useUserSports(uid);
  const { state, flash } = useSaveState();

  const byId = React.useMemo(() => {
    const map = new Map<string, UserSportRow>();
    (userSports.data ?? []).forEach((r) => map.set(r.sport_id, r));
    return map;
  }, [userSports.data]);

  const overall = React.useMemo(() => {
    const rows = userSports.data ?? [];
    if (rows.length === 0) return 0;
    const total = rows.reduce(
      (sum, r) => sum + (SKILL_LEVELS.indexOf(r.skill_level) + 1),
      0,
    );
    // Scale: 1..4 → 25..100
    return Math.round((total / rows.length) * 25);
  }, [userSports.data]);

  const upsertSport = useMutation({
    mutationFn: async (vars: { sportId: string; level: SkillLevel }) => {
      if (!uid) throw new Error("Not signed in");
      const { error } = await supabase
        .from("user_sports")
        .upsert(
          {
            user_id: uid,
            sport_id: vars.sportId,
            skill_level: vars.level,
          },
          { onConflict: "user_id,sport_id" },
        );
      if (error) throw error;
      // Mirror primary sport's skill into user_sport_prefs for app-wide sync
      await supabase
        .from("user_sport_prefs")
        .upsert(
          { user_id: uid, skill_level: vars.level },
          { onConflict: "user_id" },
        );
    },
    onMutate: () => flash("saving"),
    onError: (e: any) => {
      flash("error");
      toast.error(e?.message ?? "Could not save skill");
    },
    onSuccess: () => {
      flash("saved");
      qc.invalidateQueries({ queryKey: ["user_sports", uid] });
    },
  });

  const removeSport = useMutation({
    mutationFn: async (sportId: string) => {
      if (!uid) throw new Error("Not signed in");
      const { error } = await supabase
        .from("user_sports")
        .delete()
        .eq("user_id", uid)
        .eq("sport_id", sportId);
      if (error) throw error;
    },
    onMutate: () => flash("saving"),
    onError: (e: any) => {
      flash("error");
      toast.error(e?.message ?? "Could not remove sport");
    },
    onSuccess: () => {
      flash("saved");
      qc.invalidateQueries({ queryKey: ["user_sports", uid] });
    },
  });

  const [expanded, setExpanded] = React.useState(false);
  const visibleSports = React.useMemo(() => {
    const list = sports.data ?? [];
    if (expanded) return list;
    // Show user's sports + first few populars
    const userIds = new Set(byId.keys());
    const populars = ["football", "futsal", "basketball", "badminton", "padel"];
    const priority = list.filter(
      (s) => userIds.has(s.id) || populars.includes(s.slug),
    );
    return priority;
  }, [sports.data, byId, expanded]);

  return (
    <SectionCard
      icon={Trophy}
      title="Skill levels"
      subtitle="Multi-select sports and set your level on each. Live overall rating shown."
      save={state}
      rightSlot={<OverallRating value={overall} />}
    >
      {sports.isLoading || userSports.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-16 w-full rounded-2xl" />
        </div>
      ) : (
        <div className="space-y-2">
          {visibleSports.map((sport) => {
            const current = byId.get(sport.id);
            const selected = !!current;
            return (
              <SkillRow
                key={sport.id}
                sport={sport}
                selected={selected}
                level={current?.skill_level ?? "beginner"}
                onToggle={() => {
                  if (selected) removeSport.mutate(sport.id);
                  else upsertSport.mutate({ sportId: sport.id, level: "beginner" });
                }}
                onLevel={(lv) =>
                  upsertSport.mutate({ sportId: sport.id, level: lv })
                }
              />
            );
          })}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex w-full items-center justify-center gap-1 rounded-2xl border border-dashed border-border py-2 text-[11px] font-semibold text-mist transition hover:border-emerald-glow/40 hover:text-emerald-glow"
          >
            {expanded ? "Show fewer sports" : "Show all sports"}
            <ChevronDown
              className={`h-3 w-3 transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      )}
    </SectionCard>
  );
}

function OverallRating({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/5 px-2.5 py-1">
      <Sparkles className="h-3 w-3 text-gold" />
      <span className="font-display text-[11px] font-bold text-gold">
        {value} <span className="opacity-70">/ 100</span>
      </span>
    </div>
  );
}

function SkillRow({
  sport,
  selected,
  level,
  onToggle,
  onLevel,
}: {
  sport: SportRow;
  selected: boolean;
  level: SkillLevel;
  onToggle: () => void;
  onLevel: (lv: SkillLevel) => void;
}) {
  return (
    <motion.div
      layout
      className="relative overflow-hidden rounded-2xl border bg-card/40 p-3 transition"
      animate={{
        borderColor: selected ? "oklch(0.78 0.18 160 / 0.55)" : "var(--border)",
        boxShadow: selected
          ? "0 0 0 1px oklch(0.78 0.18 160 / 0.35), 0 0 22px oklch(0.78 0.18 160 / 0.18)"
          : "0 0 0 0 transparent",
      }}
      transition={{ type: "spring", stiffness: 280, damping: 26 }}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span
            className={`grid h-7 w-7 place-items-center rounded-full border ${
              selected
                ? "border-emerald-glow/60 bg-emerald-glow/15 text-emerald-glow"
                : "border-border bg-card/50 text-mist"
            }`}
          >
            {selected ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-pearl">{sport.name}</span>
            <span className="block truncate text-[10px] text-mist">
              {selected ? `${SKILL_LABEL[level]} level` : "Tap to add this sport"}
            </span>
          </span>
        </button>
      </div>
      <AnimatePresence initial={false}>
        {selected && (
          <motion.div
            key="slider"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {SKILL_LEVELS.map((lv) => {
                const active = level === lv;
                return (
                  <motion.button
                    key={lv}
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => onLevel(lv)}
                    className={`relative rounded-xl border px-1.5 py-1.5 text-[10px] font-bold uppercase tracking-wider transition ${
                      active
                        ? "border-emerald-glow/60 bg-emerald-glow/15 text-emerald-glow"
                        : "border-border bg-card/40 text-mist hover:text-pearl"
                    }`}
                  >
                    {SKILL_LABEL[lv]}
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/* ========================== 2. Preferred positions ========================== */

function PositionsSection() {
  const uid = useCurrentUserId();
  const qc = useQueryClient();
  const sports = useSports();
  const userSports = useUserSports(uid);
  const { state, flash } = useSaveState();

  const sportsWithPositions = React.useMemo(() => {
    const userRows = userSports.data ?? [];
    return userRows
      .map((r) => {
        const sport = (sports.data ?? []).find((s) => s.id === r.sport_id);
        if (!sport) return null;
        return { sport, row: r };
      })
      .filter((x): x is { sport: SportRow; row: UserSportRow } => !!x);
  }, [sports.data, userSports.data]);

  const setPositions = useMutation({
    mutationFn: async (vars: { row: UserSportRow; positions: string[] }) => {
      if (!uid) throw new Error("Not signed in");
      const { error } = await supabase
        .from("user_sports")
        .update({ positions: vars.positions })
        .eq("id", vars.row.id);
      if (error) throw error;
      // Sync primary position into preferences
      if (vars.positions[0]) {
        await supabase
          .from("user_sport_prefs")
          .upsert(
            { user_id: uid, preferred_position: vars.positions[0] },
            { onConflict: "user_id" },
          );
      }
    },
    onMutate: () => flash("saving"),
    onError: (e: any) => {
      flash("error");
      toast.error(e?.message ?? "Could not save positions");
    },
    onSuccess: () => {
      flash("saved");
      qc.invalidateQueries({ queryKey: ["user_sports", uid] });
    },
  });

  return (
    <SectionCard
      icon={Target}
      title="Preferred positions"
      subtitle="Pick a primary + secondary position per sport. Duplicates are blocked."
      save={state}
    >
      {sportsWithPositions.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/30 px-4 py-6 text-center text-xs text-mist">
          Add a sport above to set positions.
        </p>
      ) : (
        <div className="space-y-3">
          {sportsWithPositions.map(({ sport, row }) => {
            const preset = POSITIONS_BY_SLUG[sport.slug];
            if (!preset) {
              return (
                <div
                  key={sport.id}
                  className="rounded-2xl border border-border bg-card/40 p-3 text-[11px] text-mist"
                >
                  <span className="block text-pearl">{sport.name}</span>
                  Positions not tracked for this sport.
                </div>
              );
            }
            const current = row.positions ?? [];
            const primary = current[0] ?? null;
            const secondary = current[1] ?? null;

            const updateSlot = (slot: 0 | 1, pos: string | null) => {
              const other = slot === 0 ? secondary : primary;
              if (pos && pos === other) {
                toast.error("Primary and secondary must differ");
                return;
              }
              const next: string[] = [];
              if (slot === 0) {
                if (pos) next.push(pos);
                if (secondary) next.push(secondary);
              } else {
                if (primary) next.push(primary);
                if (pos) next.push(pos);
              }
              setPositions.mutate({ row, positions: next });
            };

            return (
              <div
                key={sport.id}
                className="rounded-2xl border border-border bg-card/40 p-3"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-pearl">{sport.name}</span>
                  <span className="text-[10px] uppercase tracking-wider text-mist">
                    {SKILL_LABEL[row.skill_level]}
                  </span>
                </div>
                <PositionPicker
                  label="Primary"
                  options={preset}
                  value={primary}
                  disabled={secondary ?? undefined}
                  onChange={(p) => updateSlot(0, p)}
                />
                <div className="mt-2">
                  <PositionPicker
                    label="Secondary"
                    options={preset}
                    value={secondary}
                    disabled={primary ?? undefined}
                    onChange={(p) => updateSlot(1, p)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

function PositionPicker({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: string[];
  value: string | null;
  disabled?: string;
  onChange: (p: string | null) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-glow/80">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = opt === value;
          const isDisabled = !!disabled && opt === disabled;
          return (
            <motion.button
              key={opt}
              type="button"
              whileTap={{ scale: 0.94 }}
              disabled={isDisabled}
              onClick={() => onChange(active ? null : opt)}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                active
                  ? "border-emerald-glow/60 bg-emerald-glow/15 text-emerald-glow"
                  : isDisabled
                    ? "border-border bg-card/30 text-mist/50"
                    : "border-border bg-card/50 text-pearl hover:border-emerald-glow/40"
              }`}
              title={isDisabled ? "Already chosen as the other position" : ""}
            >
              {opt}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

/* ========================== 3. Dominant foot ========================== */

function useDominantFoot(uid: string | null) {
  return useQuery({
    queryKey: ["dominant_foot", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles_private")
        .select("dominant_foot")
        .eq("id", uid!)
        .maybeSingle();
      if (error) throw error;
      return (data?.dominant_foot as Foot | null) ?? null;
    },
  });
}

function DominantFootSection() {
  const uid = useCurrentUserId();
  const qc = useQueryClient();
  const q = useDominantFoot(uid);
  const { state, flash } = useSaveState();

  const setFoot = useMutation({
    mutationFn: async (foot: Foot) => {
      if (!uid) throw new Error("Not signed in");
      const { error } = await supabase
        .from("profiles_private")
        .upsert({ id: uid, dominant_foot: foot }, { onConflict: "id" });
      if (error) throw error;
    },
    onMutate: () => flash("saving"),
    onError: (e: any) => {
      flash("error");
      toast.error(e?.message ?? "Could not save");
    },
    onSuccess: () => {
      flash("saved");
      qc.invalidateQueries({ queryKey: ["dominant_foot", uid] });
    },
  });

  return (
    <SectionCard
      icon={Footprints}
      title="Dominant foot"
      subtitle="Single-select. Synced to sessions, matchmaking, and your public profile."
      save={state}
    >
      {q.isLoading ? (
        <Skeleton className="h-11 w-full rounded-2xl" />
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {FOOT_OPTIONS.map((opt) => {
            const active = q.data === opt.value;
            return (
              <motion.button
                key={opt.value}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setFoot.mutate(opt.value)}
                className={`relative rounded-2xl border py-3 text-sm font-semibold transition ${
                  active
                    ? "border-emerald-glow/60 bg-emerald-glow/15 text-emerald-glow"
                    : "border-border bg-card/40 text-pearl hover:border-emerald-glow/40"
                }`}
                style={
                  active
                    ? {
                        boxShadow:
                          "0 0 0 1px oklch(0.78 0.18 160 / 0.4), 0 0 18px oklch(0.78 0.18 160 / 0.25)",
                      }
                    : undefined
                }
              >
                {opt.label}
                {active && (
                  <motion.span
                    layoutId="foot-indicator"
                    aria-hidden
                    className="absolute -bottom-px left-1/2 h-[2px] w-8 -translate-x-1/2 rounded-full bg-emerald-glow"
                    style={{ boxShadow: "0 0 10px oklch(0.78 0.18 160 / 0.8)" }}
                  />
                )}
              </motion.button>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

/* ========================== 4. Club badges ========================== */

interface ClubBadge {
  club_id: string;
  role: string;
  joined_at: string;
  club: { id: string; name: string; slug: string; logo_url: string | null } | null;
}

function ClubBadgesSection() {
  const uid = useCurrentUserId();
  const q = useQuery<ClubBadge[]>({
    queryKey: ["club_badges", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("club_members")
        .select("club_id, role, joined_at, clubs!club_members_club_id_fkey(id, name, slug, logo_url)")
        .eq("user_id", uid!)
        .order("joined_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r: any) => ({
        club_id: r.club_id,
        role: r.role,
        joined_at: r.joined_at,
        club: r.clubs,
      }));
    },
  });

  return (
    <SectionCard
      icon={Medal}
      title="Club badges"
      subtitle="Verified by club membership. Earned badges display on your profile and cards."
      rightSlot={
        <Link
          to="/_tabs/clubs"
          className="text-[10px] font-bold uppercase tracking-wider text-emerald-glow hover:underline"
        >
          Browse clubs
        </Link>
      }
    >
      {q.isLoading ? (
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="aspect-square w-full rounded-2xl" />
          ))}
        </div>
      ) : (q.data ?? []).length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/30 px-4 py-6 text-center text-xs text-mist">
          Join or create a club to earn your first badge.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {q.data!.map((b) => (
            <ClubBadgeTile key={b.club_id} badge={b} />
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function ClubBadgeTile({ badge }: { badge: ClubBadge }) {
  const verified = ["owner", "admin", "captain"].includes(badge.role);
  const name = badge.club?.name ?? "Club";
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <Link
      to={badge.club?.slug ? "/clubs/$clubId" : "/_tabs/clubs"}
      params={badge.club?.slug ? ({ clubId: badge.club.id } as any) : undefined}
      className="group relative aspect-square overflow-hidden rounded-2xl border border-border bg-card/40 p-2"
    >
      <motion.div
        whileHover={{ scale: 1.04 }}
        transition={{ type: "spring", stiffness: 300, damping: 18 }}
        className="flex h-full w-full flex-col items-center justify-center gap-1"
      >
        {badge.club?.logo_url ? (
          <img
            src={badge.club.logo_url}
            alt={name}
            className="h-10 w-10 rounded-full object-cover ring-1 ring-emerald-glow/30"
          />
        ) : (
          <span className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-emerald-glow/30 to-emerald-core/30 text-[10px] font-bold text-pearl ring-1 ring-emerald-glow/30">
            {initials || "C"}
          </span>
        )}
        <span className="line-clamp-1 text-center text-[10px] font-semibold text-pearl">
          {name}
        </span>
        <span className="text-[9px] uppercase tracking-wider text-mist">{badge.role}</span>
      </motion.div>
      {verified && (
        <span
          className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-emerald-glow text-onyx"
          title="Verified role"
        >
          <ShieldCheck className="h-2.5 w-2.5" />
        </span>
      )}
    </Link>
  );
}

/* ========================== 5. Achievement history ========================== */

interface CustomAch {
  id: string;
  kind: "trophy" | "award" | "stat";
  title: string;
  description: string | null;
  stat_value: string | null;
  achieved_at: string;
}

function AchievementHistorySection() {
  const uid = useCurrentUserId();
  const qc = useQueryClient();
  const { state, flash } = useSaveState();
  const [adding, setAdding] = React.useState(false);

  const q = useQuery<CustomAch[]>({
    queryKey: ["custom_achievements", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_custom_achievements")
        .select("id, kind, title, description, stat_value, achieved_at")
        .eq("user_id", uid!)
        .order("achieved_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CustomAch[];
    },
  });

  const addAch = useMutation({
    mutationFn: async (payload: {
      kind: CustomAch["kind"];
      title: string;
      description: string;
      stat_value: string;
      achieved_at: string;
    }) => {
      if (!uid) throw new Error("Not signed in");
      const { error } = await supabase.from("user_custom_achievements").insert({
        user_id: uid,
        kind: payload.kind,
        title: payload.title.trim(),
        description: payload.description.trim() || null,
        stat_value: payload.stat_value.trim() || null,
        achieved_at: payload.achieved_at,
      });
      if (error) throw error;
    },
    onMutate: () => flash("saving"),
    onError: (e: any) => {
      flash("error");
      toast.error(e?.message ?? "Could not add");
    },
    onSuccess: () => {
      flash("saved");
      setAdding(false);
      qc.invalidateQueries({ queryKey: ["custom_achievements", uid] });
    },
  });

  const removeAch = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("user_custom_achievements")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: () => flash("saving"),
    onError: (e: any) => {
      flash("error");
      toast.error(e?.message ?? "Could not delete");
    },
    onSuccess: () => {
      flash("saved");
      qc.invalidateQueries({ queryKey: ["custom_achievements", uid] });
    },
  });

  return (
    <SectionCard
      icon={History}
      title="Achievement history"
      subtitle="Trophies, awards, and personal stats. Sorted by newest."
      save={state}
      rightSlot={
        <GhostButton onClick={() => setAdding((v) => !v)}>
          <Plus className="h-3 w-3" /> {adding ? "Close" : "Add"}
        </GhostButton>
      }
    >
      <AnimatePresence initial={false}>
        {adding && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-3 overflow-hidden"
          >
            <AddAchievementForm
              onSubmit={(payload) => addAch.mutate(payload)}
              pending={addAch.isPending}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {q.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-14 rounded-2xl" />
          <Skeleton className="h-14 rounded-2xl" />
        </div>
      ) : (q.data ?? []).length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/30 px-4 py-6 text-center text-xs text-mist">
          No entries yet. Add your first trophy, award, or stat.
        </p>
      ) : (
        <ol className="relative space-y-2 pl-4">
          <span
            aria-hidden
            className="absolute left-1.5 top-2 bottom-2 w-px bg-gradient-to-b from-emerald-glow/50 via-border to-transparent"
          />
          {q.data!.map((a) => (
            <TimelineItem key={a.id} ach={a} onDelete={() => removeAch.mutate(a.id)} />
          ))}
        </ol>
      )}
    </SectionCard>
  );
}

function TimelineItem({ ach, onDelete }: { ach: CustomAch; onDelete: () => void }) {
  const kindMeta = {
    trophy: { icon: Trophy, label: "Trophy", color: "text-gold" },
    award: { icon: Medal, label: "Award", color: "text-emerald-glow" },
    stat: { icon: Sparkles, label: "Stat", color: "text-emerald-glow" },
  }[ach.kind];
  const Icon = kindMeta.icon;
  return (
    <motion.li
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.25 }}
      className="relative rounded-2xl border border-border bg-card/40 p-3"
    >
      <span
        aria-hidden
        className="absolute -left-4 top-3 grid h-3 w-3 place-items-center rounded-full bg-emerald-glow ring-2 ring-background"
        style={{ boxShadow: "0 0 8px oklch(0.78 0.18 160 / 0.7)" }}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Icon className={`h-3.5 w-3.5 ${kindMeta.color}`} />
            <span className="text-[10px] font-bold uppercase tracking-wider text-mist">
              {kindMeta.label}
            </span>
            <span className="text-[10px] text-mist">
              · {new Date(ach.achieved_at).toLocaleDateString()}
            </span>
          </div>
          <p className="mt-0.5 text-sm font-semibold text-pearl">{ach.title}</p>
          {ach.stat_value && (
            <p className="text-[11px] text-emerald-glow">{ach.stat_value}</p>
          )}
          {ach.description && (
            <p className="mt-1 text-[11px] text-mist">{ach.description}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete"
          className="rounded-full p-1 text-mist transition hover:bg-rose-500/10 hover:text-rose-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </motion.li>
  );
}

function AddAchievementForm({
  onSubmit,
  pending,
}: {
  onSubmit: (p: {
    kind: CustomAch["kind"];
    title: string;
    description: string;
    stat_value: string;
    achieved_at: string;
  }) => void;
  pending: boolean;
}) {
  const [kind, setKind] = React.useState<CustomAch["kind"]>("trophy");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [statValue, setStatValue] = React.useState("");
  const [achievedAt, setAchievedAt] = React.useState(
    new Date().toISOString().slice(0, 10),
  );
  const [touched, setTouched] = React.useState(false);
  const titleError = touched && title.trim().length < 2 ? "Title required" : null;

  return (
    <div className="space-y-2 rounded-2xl border border-emerald-glow/30 bg-card/50 p-3">
      <div className="flex gap-1.5">
        {(["trophy", "award", "stat"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`flex-1 rounded-full border px-2 py-1 text-[11px] font-semibold capitalize transition ${
              kind === k
                ? "border-emerald-glow/60 bg-emerald-glow/15 text-emerald-glow"
                : "border-border bg-card/40 text-mist"
            }`}
          >
            {k}
          </button>
        ))}
      </div>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => setTouched(true)}
        placeholder="Title (e.g. State Championship MVP)"
        maxLength={120}
        className="w-full rounded-xl border border-border bg-card/60 px-3 py-2 text-sm text-pearl placeholder:text-mist/60 focus:border-emerald-glow/60 focus:outline-none"
      />
      {titleError && <p className="text-[10px] text-rose-300">{titleError}</p>}
      <input
        value={statValue}
        onChange={(e) => setStatValue(e.target.value)}
        placeholder="Stat / score (optional, e.g. 5 goals)"
        maxLength={60}
        className="w-full rounded-xl border border-border bg-card/60 px-3 py-2 text-sm text-pearl placeholder:text-mist/60 focus:border-emerald-glow/60 focus:outline-none"
      />
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Notes (optional)"
        rows={2}
        maxLength={500}
        className="w-full resize-none rounded-xl border border-border bg-card/60 px-3 py-2 text-sm text-pearl placeholder:text-mist/60 focus:border-emerald-glow/60 focus:outline-none"
      />
      <div className="flex items-center gap-2">
        <input
          type="date"
          value={achievedAt}
          onChange={(e) => setAchievedAt(e.target.value)}
          max={new Date().toISOString().slice(0, 10)}
          className="flex-1 rounded-xl border border-border bg-card/60 px-3 py-2 text-xs text-pearl focus:border-emerald-glow/60 focus:outline-none"
        />
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          disabled={pending || title.trim().length < 2}
          onClick={() => {
            setTouched(true);
            if (title.trim().length < 2) return;
            onSubmit({ kind, title, description, stat_value: statValue, achieved_at: achievedAt });
            setTitle("");
            setDescription("");
            setStatValue("");
          }}
          className="inline-flex items-center gap-1 rounded-xl bg-emerald-glow px-4 py-2 text-xs font-bold text-onyx disabled:opacity-50"
        >
          {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArrowRight className="h-3 w-3" />}
          Save
        </motion.button>
      </div>
    </div>
  );
}

/* ========================== 6. Attendance reputation ========================== */

function AttendanceReputationSection() {
  const uid = useCurrentUserId();
  const q = useQuery({
    queryKey: ["attendance_rep", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("session_participants")
        .select("status, attended_at, joined_at")
        .eq("user_id", uid!);
      if (error) throw error;
      const rows = data ?? [];
      const joined = rows.filter((r) =>
        ["joined", "attended"].includes(r.status as string),
      ).length;
      const attended = rows.filter((r) => !!r.attended_at).length;
      const noShows = joined - attended;
      const pct = joined > 0 ? Math.round((attended / joined) * 100) : 0;
      return { joined, attended, noShows: Math.max(0, noShows), pct, total: rows.length };
    },
  });

  const tier =
    !q.data || q.data.joined === 0
      ? { label: "New", color: "text-mist", border: "border-border" }
      : q.data.pct >= 90
        ? { label: "Reliable", color: "text-emerald-glow", border: "border-emerald-glow/60" }
        : q.data.pct >= 70
          ? { label: "Steady", color: "text-gold", border: "border-gold/60" }
          : { label: "Building", color: "text-rose-300", border: "border-rose-500/40" };

  return (
    <SectionCard
      icon={CalendarCheck}
      title="Attendance reputation"
      subtitle="Auto-calculated from your sessions. Higher reliability = priority on invites."
      rightSlot={
        <span
          className={`rounded-full border ${tier.border} bg-card/60 px-2 py-0.5 text-[10px] font-bold ${tier.color}`}
        >
          {tier.label}
        </span>
      }
    >
      {q.isLoading ? (
        <Skeleton className="h-20 w-full rounded-2xl" />
      ) : !q.data || q.data.joined === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/30 px-4 py-6 text-center text-xs text-mist">
          Join a session to start building your reputation.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="font-display text-3xl font-bold text-pearl">
                {q.data.pct}
                <span className="ml-1 text-base font-normal text-mist">%</span>
              </p>
              <p className="text-[11px] text-mist">Reliability score</p>
            </div>
            <div className="text-right text-[11px] text-mist">
              <p>
                <span className="text-pearl">{q.data.attended}</span> attended
              </p>
              <p>
                <span className="text-pearl">{q.data.noShows}</span> no-shows
              </p>
            </div>
          </div>
          <div className="relative h-2 overflow-hidden rounded-full bg-card/60">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${q.data.pct}%` }}
              transition={{ type: "spring", stiffness: 120, damping: 20 }}
              className="h-full rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow"
              style={{ boxShadow: "0 0 12px oklch(0.78 0.18 160 / 0.7)" }}
            />
          </div>
        </div>
      )}
    </SectionCard>
  );
}
