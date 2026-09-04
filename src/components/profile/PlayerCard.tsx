/**
 * Luxury ILWIR Sports Player Card — obsidian + gold frame, neon-green glow,
 * holographic shine sweep, real stats with tap-to-explain tiles.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { Calendar, MapPin, Zap, Trophy, Shield } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getPlayerInsights } from "@/lib/player-insights.functions";
import { getAthleteStats } from "@/lib/athlete-stats.functions";
import { useMembership } from "@/hooks/use-membership";
import { hasPerk, requiredTierFor, type MembershipTier } from "@/lib/membership-perks";
import { cn } from "@/lib/utils";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { TierName } from "@/components/identity/TierName";
import { TIER_THEME } from "@/lib/tier-theme";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

const ICONS = {
  calendar: Calendar,
  map: MapPin,
  bolt: Zap,
  trophy: Trophy,
  shield: Shield,
} as const;

type Props = {
  name: string;
  avatarUrl?: string | null;
  initial: string;
  level: number;
  sport?: string | null;
  position?: string | null;
  energy?: string | null;
  verified?: boolean;
  streak: { currentDays: number; longestDays: number };
};

export function PlayerCard({
  name,
  avatarUrl,
  initial,
  level,
  sport,
  position,
  energy,
  verified = false,
  streak,
}: Props) {
  const { t } = useI18n();
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const membership = useMembership();
  const insightsFn = useServerFn(getPlayerInsights);
  const statsFn = useServerFn(getAthleteStats);

  const insightsQ = useQuery({
    queryKey: ["player-insights", user?.id],
    enabled: !!user,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
    queryFn: () => insightsFn({}),
  });

  const statsQ = useQuery({
    queryKey: ["athlete-stats", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: () => statsFn({}),
  });

  const data = insightsQ.data;
  const s = statsQ.data;
  const stats = s?.stats ?? [];
  const rank = s?.rank ?? { title: "Rising Rookie", tier: "bronze" as const };
  const live = (s?.liveStatus ?? "idle") as "live" | "upcoming" | "idle";
  const membershipKnown = membership.isResolved && membership.tier !== null;
  const membershipUnavailable =
    membership.isError || (membership.isReady && !membershipKnown) || data?.membershipUnavailable;
  const effectiveTier = membershipKnown ? membership.tier : null;
  // The wrapper still needs a neutral theme while the membership read is
  // unavailable. This is styling only; the avatar/name below stay unadorned.
  const visualTier = effectiveTier ? asDisplayTier(effectiveTier) : "free";
  const tierTheme = TIER_THEME[visualTier];
  const canSeeAdvancedInsights =
    membershipKnown && hasPerk(effectiveTier as MembershipTier, "ai.advancedInsights");
  const aiRequiredTier = requiredTierFor("ai.advancedInsights");

  const liveDot =
    live === "live"
      ? { color: "var(--emerald-glow)", label: t("profile.status.live") }
      : live === "upcoming"
        ? { color: "var(--gold)", label: t("profile.status.today") }
        : null;

  return (
    <section className="px-5 pt-5">
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[28px] p-[2px]"
        style={{
          background: tierTheme.ringGradient,
          boxShadow: `0 0 0 1px ${tierTheme.glow}, 0 30px 70px -25px ${tierTheme.glow}`,
        }}
      >
        {/* Static outer glow — per ILWIR motion policy (no ambient loops off /) */}
        <span
          aria-hidden
          className="pointer-events-none absolute -inset-4 rounded-[34px] blur-2xl"
          style={{ background: "oklch(0.78 0.17 156 / 0.22)" }}
        />

        <div
          className="relative overflow-hidden rounded-[26px] p-5"
          style={{
            background:
              "linear-gradient(160deg, oklch(0.13 0.02 160) 0%, oklch(0.07 0.005 160) 55%, oklch(0.11 0.04 80 / 0.95) 100%)",
          }}
        >
          {/* Static holographic sheen */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(115deg, transparent 30%, oklch(1 0 0 / 0.08) 50%, transparent 70%)",
            }}
          />
          {/* corner glows */}
          <span
            aria-hidden
            className="pointer-events-none absolute -left-12 -top-12 h-40 w-40 rounded-full blur-3xl"
            style={{ background: "oklch(0.68 0.16 158 / 0.4)" }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -right-12 -bottom-12 h-40 w-40 rounded-full blur-3xl"
            style={{ background: "oklch(0.78 0.13 80 / 0.35)" }}
          />

          {/* header row */}
          <div className="relative flex items-start gap-4">
            <div className="relative shrink-0">
              {membershipKnown ? (
                <AvatarTier
                  userId={user?.id}
                  avatarUrl={avatarUrl}
                  displayName={name || initial}
                  tier={visualTier}
                  size={76}
                  level={level}
                  verified={verified}
                  noOpen
                />
              ) : (
                <PlayerAvatar
                  userId={user?.id}
                  avatarUrl={avatarUrl}
                  displayName={name || initial}
                  size={76}
                  level={level}
                  verified={verified}
                  noOpen
                  tier={null}
                />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="font-display text-[10px] font-bold uppercase tracking-[0.32em] text-gold">
                  <DiamondIcon className="mr-1 inline h-3 w-3" />
                  Player Card
                </p>
                {liveDot && (
                  <span
                    className="ml-auto flex items-center gap-1.5 rounded-full border border-border/50 bg-background/50 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.22em]"
                    style={{ color: liveDot.color }}
                  >
                    <span
                      className="block h-1.5 w-1.5 rounded-full"
                      style={{
                        background: liveDot.color,
                        boxShadow: `0 0 8px ${liveDot.color}`,
                      }}
                    />
                    {liveDot.label}
                  </span>
                )}
              </div>

              <h3 className="mt-1 flex min-w-0 items-center gap-1.5 font-display text-xl font-black leading-tight">
                {membershipKnown ? (
                  <TierName
                    name={name}
                    tier={visualTier}
                    verified={verified}
                    className="min-w-0 truncate text-xl"
                    fallbackColor="text-pearl"
                  />
                ) : (
                  <span className="min-w-0 truncate text-xl font-bold text-pearl">{name}</span>
                )}
              </h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px]">
                <span className="font-mono uppercase tracking-[0.2em] text-mist">
                  ID · ILW-{s?.ilwirId ?? "•••••"}
                </span>
                <span className="text-gold">·</span>
                <span
                  className="font-display font-bold uppercase tracking-[0.18em] text-gold"
                  style={{ textShadow: "0 0 12px oklch(0.86 0.08 84 / 0.4)" }}
                >
                  {rank.title}
                </span>
                {(s?.honours ?? 0) > 0 && (
                  <>
                    <span className="text-gold">·</span>
                    <Link
                      to={"/leagues" as never}
                      className="font-mono uppercase tracking-[0.18em] text-gold hover:underline"
                      data-testid="player-card-honours"
                      title="Flex match honours earned from peers"
                    >
                      {s?.honours} Honours
                    </Link>
                  </>
                )}
              </div>
              <p
                className="mt-1 line-clamp-1 font-display text-sm font-bold text-emerald-glow"
                style={{ textShadow: "0 0 18px oklch(0.78 0.16 160 / 0.55)" }}
              >
                {data?.archetype ?? "Identity forming…"}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {sport && (
                  <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
                    {sport}
                  </span>
                )}
                {position && (
                  <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold">
                    {position}
                  </span>
                )}
                {energy && (
                  <span className="rounded-full border border-border bg-card/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-mist">
                    {energy}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* triple stat strip */}
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {[
              {
                k: "Streak",
                v: `${streak.currentDays}d`,
                sub: `Longest ${streak.longestDays}`,
              },
              { k: "MVPs", v: `${s?.wins ?? 0}`, sub: "earned" },
              { k: "Attendance", v: `${s?.consistency ?? 0}%`, sub: "60d" },
            ].map((t) => (
              <div
                key={t.k}
                className="rounded-xl border border-gold/20 bg-background/40 px-2.5 py-2 text-center backdrop-blur-md"
              >
                <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist">{t.k}</p>
                <p
                  className="font-display text-base font-black leading-tight text-pearl"
                  style={{ textShadow: "0 0 10px oklch(0.78 0.17 156 / 0.35)" }}
                >
                  {t.v}
                </p>
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-gold/70">
                  {t.sub}
                </p>
              </div>
            ))}
          </div>

          {/* stat grid */}
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {stats.map((stat) => (
              <div
                key={stat.key}
                className="relative overflow-hidden rounded-xl border border-border/60 bg-background/40 px-3 py-2 text-left backdrop-blur-md"
              >
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist">
                    {stat.key}
                  </p>
                </div>
                <p
                  className={cn(
                    "font-display text-lg font-black leading-none",
                    stat.value >= 85
                      ? "text-gold"
                      : stat.value >= 70
                        ? "text-emerald-glow"
                        : "text-pearl",
                  )}
                  style={
                    stat.value >= 85
                      ? { textShadow: "0 0 12px oklch(0.78 0.13 80 / 0.65)" }
                      : undefined
                  }
                >
                  {stat.value}
                </p>
                <span
                  className="mt-1 block h-1 overflow-hidden rounded-full bg-muted/60"
                  aria-hidden
                >
                  <motion.span
                    className="block h-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${stat.value}%` }}
                    transition={{ type: "spring", stiffness: 180, damping: 22 }}
                    style={{
                      background:
                        stat.value >= 85
                          ? "linear-gradient(90deg, var(--emerald-glow), var(--gold))"
                          : "linear-gradient(90deg, var(--emerald-core), var(--emerald-glow))",
                    }}
                  />
                </span>
              </div>
            ))}
          </div>

          {/* AI insights */}
          {canSeeAdvancedInsights && (data?.insights?.length ?? 0) > 0 && (
            <div className="relative mt-5 space-y-2">
              <p className="font-display text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">
                AI Insights
              </p>
              {(data?.insights ?? []).map((it, i) => {
                const Icon = ICONS[it.icon] ?? Zap;
                return (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.1 + i * 0.08, duration: 0.4 }}
                    className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-background/30 px-3 py-2 backdrop-blur-md"
                  >
                    <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-gradient-emerald shadow-emerald-soft">
                      <Icon className="h-3.5 w-3.5 text-onyx" />
                    </span>
                    <p className="text-[12px] leading-snug text-pearl/90">{it.text}</p>
                  </motion.div>
                );
              })}
            </div>
          )}

          {membershipUnavailable ? (
            <div className="relative mt-5 rounded-2xl border border-border/60 bg-background/30 px-3 py-3 text-center">
              <p className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-mist">
                {t("membership.statusUnavailable")}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-mist">
                {t("membership.insightsHidden")}
              </p>
            </div>
          ) : !canSeeAdvancedInsights ? (
            <div className="relative mt-5 rounded-2xl border border-gold/30 bg-gold/[0.06] px-3 py-3 text-center">
              <p className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
                🔒 AI Insights — unlock with {aiRequiredTier}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-mist">
                Pro coaching reveals the next move to raise your OVR fastest.
              </p>
              <Link
                to={"/membership" as never}
                className="mt-3 inline-flex rounded-full bg-gold px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-onyx hover:bg-gold/90"
              >
                Unlock with {aiRequiredTier}
              </Link>
            </div>
          ) : null}

          {data?.tagline && (
            <p className="relative mt-4 border-t border-border/40 pt-3 text-center font-display text-[11px] italic text-mist">
              “{data.tagline}”
            </p>
          )}
        </div>
      </motion.div>
    </section>
  );
}
