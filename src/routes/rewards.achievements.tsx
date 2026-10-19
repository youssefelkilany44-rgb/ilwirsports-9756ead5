import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Trophy, Lock, Coins, Award, Pin, Share2, HelpCircle } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { supabase } from "@/integrations/supabase/client";
import {
  getMyAchievements,
  setBadgePin,
  setDeenBadgesPublic,
  getDeenBadgesPublic,
} from "@/lib/achievements.functions";
import { copyTextWithFallback } from "@/lib/clipboard";
import { BackButton } from "@/components/navigation/BackButton";
import { APP_ORIGIN } from "@/lib/routes";
import { useAuthReady } from "@/hooks/use-user-id";
import { logQueryError } from "@/lib/query-logger";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/rewards/achievements")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({
    meta: [
      { title: "Achievements & Rewards — ILWIR" },
      {
        name: "description",
        content:
          "Track unlocked achievements and your reward points balance across the ILWIR ecosystem.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <div className="min-h-screen bg-background p-6 text-center">
      <p className="text-sm text-mist">
        Couldn't load achievements.{" "}
        {error instanceof Error && error.message ? `(${error.message})` : ""}
      </p>
      <button
        onClick={() => reset()}
        className="mt-4 rounded-full bg-emerald-core px-4 py-2 text-[12px] font-bold text-onyx"
      >
        Retry
      </button>
    </div>
  ),
  component: AchievementsPage,
});

function AchievementsPage() {
  const { user, isReady } = useAuthReady();
  const fn = useServerFn(getMyAchievements);
  const { data, error, isError, isFetching, isLoading, refetch } = useQuery({
    queryKey: ["achievements-rewards", user?.id ?? null],
    queryFn: () => fn(),
    enabled: isReady && !!user,
    retry: false,
    throwOnError: false,
  });

  const { reduced } = useMotionPreference();

  React.useEffect(() => {
    if (!isError || !error) return;
    logQueryError(["achievements-rewards", user?.id ?? null], error, {
      source: "rewards-achievements-route",
      extra: { route: "/rewards/achievements" },
    });
  }, [error, isError, user?.id]);

  // Celebrate freshly-unlocked badges (once per response).
  const celebratedRef = React.useRef<string>("");
  React.useEffect(() => {
    const nu = data?.newlyUnlocked ?? [];
    if (!nu.length) return;
    const key = nu.slice().sort().join(",");
    if (celebratedRef.current === key) return;
    celebratedRef.current = key;
    const titles = (data?.achievements ?? [])
      .filter((a: any) => nu.includes(a.code))
      .map((a: any) => a.title);
    toast.success(
      nu.length === 1 ? `🏅 ${titles[0]} unlocked!` : `🏅 ${nu.length} badges unlocked!`,
      { description: titles.slice(0, 3).join(" · ") },
    );
    if (!reduced && typeof navigator !== "undefined" && (navigator as any).vibrate) {
      try {
        (navigator as any).vibrate([12, 40, 12]);
      } catch {}
    }
  }, [data?.newlyUnlocked, data?.achievements, reduced]);

  const grouped: Record<string, any[]> = (data?.achievements ?? []).reduce(
    (acc: Record<string, any[]>, a: any) => {
      (acc[a.category] ??= []).push(a);
      return acc;
    },
    {} as Record<string, any[]>,
  );
  const unlockedCount = (data?.achievements ?? []).filter((a: any) => a.unlocked).length;

  return (
    <div className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <BackButton fallbackTo="/profile" />
        <h1 className="font-display text-base font-bold text-pearl">Achievements & Rewards</h1>
      </header>

      <section className="px-5 pt-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="aura-emerald rounded-3xl"
        >
          <div className="rounded-3xl border border-[var(--border-active-gold)] bg-gradient-onyx p-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.32em] text-gold">
              Reward Points
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-4xl font-black text-pearl">
                {data?.balance ?? 0}
              </span>
              <Coins className="h-5 w-5 text-gold" />
            </div>
            <p className="mt-1 text-[11px] text-mist">
              Earned from XP across Sport, Deen, Brotherhood and Leadership. Redeem in the store.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-center">
              <Stat label="Unlocked" value={unlockedCount} />
              <Stat label="Total" value={data?.achievements?.length ?? 0} />
            </div>
          </div>
        </motion.div>
      </section>

      {isError && (
        <section className="px-5 pt-6">
          <div className="rounded-2xl border border-border bg-card p-5 text-center">
            <p className="font-display text-sm font-bold text-pearl">Couldn't load achievements</p>
            <p className="mt-1 text-[12px] text-mist">
              Your badges are safe. Try again in a moment.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="mt-4 inline-flex items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-pearl disabled:opacity-60"
            >
              Retry
            </button>
          </div>
        </section>
      )}

      <section className="px-5 pt-6">
        <h2 className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
          Achievements
        </h2>

        {(isLoading || !isReady) && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-card" />
            ))}
          </div>
        )}

        {!isLoading &&
          !isError &&
          Object.entries(grouped).map(([cat, items]) => (
            <div key={cat} className="mt-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[9px] font-bold uppercase tracking-[0.28em] text-mist">{cat}</p>
                {cat === "barakah" && <DeenVisibilityToggle />}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {items.map((a: any) => (
                  <AchievementTile key={a.code} a={a} />
                ))}
              </div>
            </div>
          ))}
      </section>

      <section className="px-5 pt-8">
        <h2 className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          Recent Points
        </h2>
        <div className="mt-3 space-y-2">
          {!isError && (data?.ledger ?? []).length === 0 && (
            <p className="rounded-2xl border border-border bg-card p-4 text-center text-[12px] text-mist">
              No reward points yet. Join sessions, host, or log Deen to start earning.
            </p>
          )}
          {!isError &&
            (data?.ledger ?? []).map((l: any) => (
              <div
                key={l.id}
                className="flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3"
              >
                <div>
                  <p className="font-display text-sm font-bold text-pearl">+{l.delta} pts</p>
                  <p className="text-[10px] uppercase tracking-[0.22em] text-mist">
                    {l.source.replace(/_/g, " ")}
                  </p>
                </div>
                <p className="text-[11px] text-mist">
                  {new Date(l.created_at).toLocaleDateString([], {
                    day: "numeric",
                    month: "short",
                  })}
                </p>
              </div>
            ))}
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-black/30 px-3 py-2">
      <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">{label}</p>
      <p className="font-display text-lg font-bold text-pearl">{value}</p>
    </div>
  );
}

function rarityClasses(t?: string | null) {
  switch (t) {
    case "legendary":
      return "bg-fuchsia-500/15 text-fuchsia-200 border-fuchsia-400/30";
    case "rare":
      return "bg-sky-500/15 text-sky-200 border-sky-400/30";
    case "uncommon":
      return "bg-emerald-500/15 text-emerald-200 border-emerald-400/30";
    default:
      return "bg-mist/15 text-mist border-mist/30";
  }
}

function AchievementTile({ a }: { a: any }) {
  const qc = useQueryClient();
  const pinFn = useServerFn(setBadgePin);
  const [busy, setBusy] = React.useState(false);
  const Icon = a.unlocked ? Trophy : Lock;
  const mystery = a.is_hidden && !a.unlocked;

  async function togglePin() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await pinFn({ data: { code: a.code, pinned: !a.pinned } });
      if (!res.ok) {
        toast.error("That badge could not be pinned. Refresh and try again.");
        return;
      }
      toast.success(a.pinned ? "Unpinned" : "Pinned to profile");
      qc.invalidateQueries({ queryKey: ["achievements-rewards"] });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not update pin");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const player = (user?.user_metadata as any)?.full_name ?? "ILWIR Athlete";
    const origin = APP_ORIGIN;
    const imgUrl = `${origin}/api/public/og/badge/${a.code}?player=${encodeURIComponent(player)}`;
    const text = `I just unlocked "${a.title}" on ILWIR 🏅`;
    try {
      if (typeof navigator !== "undefined" && (navigator as any).share) {
        await (navigator as any).share({ title: a.title, text, url: imgUrl });
        return;
      }
    } catch {
      /* fall through */
    }
    const ok = await copyTextWithFallback(`${text}\n${imgUrl}`);
    toast[ok ? "success" : "error"](ok ? "Share link copied" : "Copy failed");
  }

  if (mystery) {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-dashed border-fuchsia-400/30 bg-card p-3 opacity-90">
        <div className="flex items-start gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-xl bg-fuchsia-500/15 text-fuchsia-200">
            <HelpCircle className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-[12px] font-bold text-pearl">🔒 ???</p>
            <p className="line-clamp-2 text-[10px] leading-snug text-mist">
              Hidden badge — keep playing to discover.
            </p>
          </div>
        </div>
        <span className="mt-2 inline-block rounded-full border border-fuchsia-400/30 bg-fuchsia-500/15 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.22em] text-fuchsia-200">
          Secret
        </span>
      </div>
    );
  }

  return (
    <motion.div
      whileHover={{ y: -2 }}
      className={`relative overflow-hidden rounded-2xl border p-3 ${
        a.unlocked
          ? "border-[var(--border-active-gold)] bg-gradient-onyx aura-gold"
          : "border-border bg-card opacity-70"
      }`}
    >
      {a.unlocked && (
        <div className="pointer-events-none absolute inset-0 shimmer-bar opacity-40" />
      )}
      <div className="relative flex items-start gap-2">
        <div
          className={`grid h-8 w-8 place-items-center rounded-xl ${
            a.unlocked ? "bg-gold/20 text-gold" : "bg-card text-mist"
          }`}
        >
          {a.unlocked ? <DiamondIcon className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-[12px] font-bold text-pearl">{a.title}</p>
          <p className="line-clamp-2 text-[10px] leading-snug text-mist">{a.description}</p>
        </div>
      </div>

      <div className="relative mt-2 flex flex-wrap items-center gap-1">
        {a.tier && (
          <span
            className={`inline-block rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.22em] ${
              a.tier === "platinum"
                ? "bg-pearl/20 text-pearl"
                : a.tier === "gold"
                  ? "bg-gold/20 text-gold"
                  : a.tier === "silver"
                    ? "bg-mist/20 text-mist"
                    : "bg-amber-900/30 text-amber-300"
            }`}
          >
            {a.tier}
          </span>
        )}
        {a.rarity_tier && (
          <span
            className={`inline-block rounded-full border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.22em] ${rarityClasses(a.rarity_tier)}`}
            title={`Earned by ${a.rarity_pct ?? 0}% of players`}
          >
            {a.rarity_tier}
            {a.rarity_pct != null ? ` · ${a.rarity_pct}%` : ""}
          </span>
        )}
      </div>

      {!a.unlocked && a.progress && a.progress.target > 0 && a.progress.current > 0 && (
        <div className="relative mt-2">
          <div className="h-1 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-gradient-emerald"
              style={{ width: `${Math.min(100, (a.progress.current / a.progress.target) * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-[9px] uppercase tracking-[0.22em] text-mist">
            {a.progress.current} / {a.progress.target}
          </p>
        </div>
      )}

      {a.unlocked && (
        <div className="relative mt-2 flex items-center justify-between gap-1">
          {a.unlocked_at && (
            <p className="flex items-center gap-1 text-[9px] uppercase tracking-[0.22em] text-gold">
              <Award className="h-3 w-3" />
              {new Date(a.unlocked_at).toLocaleDateString([], { day: "numeric", month: "short" })}
            </p>
          )}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={togglePin}
              disabled={busy}
              aria-label={a.pinned ? "Unpin from profile" : "Pin to profile"}
              className={`grid h-6 w-6 place-items-center rounded-full border ${
                a.pinned
                  ? "border-gold/50 bg-gold/20 text-gold"
                  : "border-border bg-card text-mist hover:text-pearl"
              }`}
            >
              <Pin className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={share}
              aria-label="Share badge"
              className="grid h-6 w-6 place-items-center rounded-full border border-border bg-card text-mist hover:text-pearl"
            >
              <Share2 className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}

function DeenVisibilityToggle() {
  const getFn = useServerFn(getDeenBadgesPublic);
  const setFn = useServerFn(setDeenBadgesPublic);
  const { data, refetch } = useQuery({
    queryKey: ["deen-badges-public"],
    queryFn: () => getFn(),
    staleTime: 60_000,
  });
  const [busy, setBusy] = React.useState(false);
  const value = !!data?.value;
  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      await setFn({ data: { value: !value } });
      toast.success(!value ? "Deen badges visible to others" : "Deen badges set to private");
      refetch();
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save");
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      className={`rounded-full border px-2 py-1 text-[9px] font-bold uppercase tracking-[0.22em] ${
        value
          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
          : "border-border bg-card text-mist hover:text-pearl"
      }`}
      aria-pressed={value}
      title="Show your Deen badges on your public profile"
    >
      {value ? "Public" : "Private"}
    </button>
  );
}
