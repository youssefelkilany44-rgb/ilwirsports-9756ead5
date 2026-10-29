import { Link } from "@tanstack/react-router";
import { memo, useEffect, useMemo, useRef } from "react";
import { motion, useInView, type Variants } from "framer-motion";
import { Crown, Shield, Zap, type LucideIcon } from "lucide-react";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { trackOnce } from "@/lib/analytics";
import { useI18n } from "@/lib/i18n";
import {
  PROOF_MOTION_TOKENS,
  type ProofMotionMode,
  type ProofMotionTokens,
} from "./proof-tiles-motion";

export type StatTone = "emerald" | "gold";

/**
 * 021 FR-004 — the four honest states a public count can be in. A read that has
 * not resolved is "unknown" (or "loading"), never a confident zero.
 */
export type CountState = "loading" | "unknown" | "error" | "stale" | "zero" | "ok";

/**
 * `failure` and `stale` come from the public snapshot's state, which is richer than
 * the value alone. A failed read is "error" (distinct from a value that was never
 * requested, "unknown"); a last-good value served past its TTL is "stale".
 */
export function countStateFor(
  raw: number | null | undefined,
  failure?: "error" | "stale" | null,
): CountState {
  if (raw === undefined) return "loading";
  if (failure === "error") return "error";
  if (failure === "stale" && typeof raw === "number" && Number.isFinite(raw)) return "stale";
  if (typeof raw !== "number" || !Number.isFinite(raw)) return "unknown";
  return raw === 0 ? "zero" : "ok";
}

export interface GlobalProofTilesProps {
  /** Use `undefined` for "loading" (skeleton). Use `null` for "unavailable" (— fallback). */
  sessions: number | null | undefined;
  /** Public snapshot state for the sessions tile only; other tiles pass nothing. */
  sessionsState?: "error" | "stale" | null;
  clubs: number | null | undefined;
  mvps: number | null | undefined;
  /** Switch between subtle and premium cascades. Defaults to "premium". */
  motionMode?: ProofMotionMode;
  /** Override individual timing tokens. */
  motionTokens?: Partial<ProofMotionTokens>;
}

interface TileConfig {
  label: string;
  raw: number | null | undefined;
  tone: StatTone;
  to: "/sessions" | "/clubs" | "/leaderboards";
  guide: string;
  Icon: LucideIcon;
}

/**
 * Global proof tiles for the Home screen.
 *
 * - Scroll-triggered cascade (animates only when in viewport).
 * - Configurable timing via `motionMode` + `motionTokens`.
 * - Honors prefers-reduced-motion AND the manual motion preference store.
 * - Memoized + rAF-friendly: framer-motion batches via rAF internally; we keep
 *   variants stable via useMemo so low-end devices don't re-compute per render.
 */
function GlobalProofTilesImpl({
  sessions,
  sessionsState,
  clubs,
  mvps,
  motionMode = "premium",
  motionTokens,
}: GlobalProofTilesProps) {
  const { reduced } = useMotionPreference();
  const { t: translate } = useI18n();
  const ref = useRef<HTMLElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });

  // Fire a one-shot analytics event the first time the cascade actually plays
  // in this browser session. Skipped when reduced-motion is on (no cascade).
  useEffect(() => {
    if (!inView || reduced) return;
    trackOnce("home_proof_tiles_cascade_play", "home_proof_tiles_cascade_play", {
      motion_mode: motionMode,
    });
  }, [inView, reduced, motionMode]);

  const t = useMemo<ProofMotionTokens>(
    () => ({ ...PROOF_MOTION_TOKENS[motionMode], ...motionTokens }),
    [motionMode, motionTokens],
  );

  const tiles = useMemo<TileConfig[]>(
    () => [
      {
        label: translate("home.proof.sessions"),
        raw: sessions,
        tone: "emerald",
        to: "/sessions",
        guide: translate("home.proof.sessionsGuide"),
        Icon: Zap,
      },
      {
        label: translate("home.proof.clubs"),
        raw: clubs,
        tone: "emerald",
        to: "/clubs",
        guide: translate("home.proof.clubsGuide"),
        Icon: Shield,
      },
      {
        label: translate("home.proof.mvps"),
        raw: mvps,
        tone: "gold",
        to: "/leaderboards",
        guide: translate("home.proof.mvpsGuide"),
        Icon: Crown,
      },
    ],
    [sessions, clubs, mvps, translate],
  );

  const { container, item, icon, dot } = useMemo<{
    container: Variants;
    item: Variants;
    icon: Variants;
    dot: Variants;
  }>(() => {
    if (reduced) {
      return {
        container: { hidden: {}, show: { transition: { staggerChildren: 0 } } },
        item: { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.2 } } },
        icon: { hidden: { opacity: 0 }, show: { opacity: 1 } },
        dot: { hidden: { opacity: 1 }, show: { opacity: 1 } },
      };
    }
    return {
      container: {
        hidden: {},
        show: { transition: { staggerChildren: t.stagger, delayChildren: t.delayChildren } },
      },
      item: {
        hidden: { opacity: 0, y: 28, scale: 0.88, filter: "blur(6px)" },
        show: {
          opacity: 1,
          y: 0,
          scale: 1,
          filter: "blur(0px)",
          transition: { type: "spring", ...t.spring },
        },
      },
      icon: {
        hidden: { scale: 0.4, rotate: -25, opacity: 0 },
        show: {
          scale: 1,
          rotate: 0,
          opacity: 1,
          transition: { type: "spring", stiffness: 480, damping: 14, delay: t.iconDelay },
        },
      },
      dot: {
        hidden: { scale: 0, opacity: 0 },
        show: {
          scale: [0, 1.6, 1],
          opacity: [0, 1, 1],
          transition: { duration: t.dotDuration, delay: t.iconDelay + 0.14, times: [0, 0.55, 1] },
        },
      },
    };
  }, [reduced, t]);

  return (
    <motion.section
      ref={ref}
      className="mx-5 mt-5 grid grid-cols-3 gap-2.5"
      data-testid="global-proof-tiles"
      data-motion-mode={motionMode}
      data-reduced-motion={reduced ? "true" : "false"}
      data-in-view={inView ? "true" : "false"}
      variants={container}
      initial="hidden"
      animate={inView ? "show" : "hidden"}
    >
      {tiles.map((s) => {
        const hasValue = typeof s.raw === "number" && Number.isFinite(s.raw);
        const isPending = s.raw === undefined;
        // 021 FR-004/FR-005 — a missing value is UNKNOWN, never a confident zero.
        const countState = countStateFor(s.raw, s.label === translate("home.proof.sessions") ? sessionsState : null);
        const displayValue = hasValue ? String(s.raw) : "—";

        /*
          D11-F5 (Phase D) — WCAG 2.5.3, label in name.

          There is deliberately no `aria-label` on this tile. There used to be
          one ("{value} {label} — guide: {guide}"), and it failed the rule in
          all seven locales: the visible text is spread over three block
          children, and axe compares the *whole* visible subtree against the
          accessible name, so any extra word between them — "guide:", the
          value's own punctuation — broke containment.

          The tile's own content is already the honest name: the value, the
          label, the guide. Deriving the name from the content makes the rule
          unbreakable in every locale and removes 14 translated strings that
          existed only to restate what the tile already shows. The loading
          state is announced by `aria-busy` below, which is the correct
          mechanism, rather than by baking the word "loading" into the name.
        */
        return (
          <motion.div key={s.label} variants={item} className="relative will-change-transform">
            <Link
              to={s.to}
              aria-busy={isPending || undefined}
              data-testid={`stat-tile-${s.label.toLowerCase()}`}
              data-state={isPending ? "loading" : hasValue ? "ready" : "fallback"}
              data-count-state={countState}
              className={
                "group relative flex min-h-11 flex-col items-center justify-center overflow-hidden rounded-2xl border p-3.5 text-center backdrop-blur-md " +
                "transition-[transform,border-color,box-shadow] duration-300 ease-out touch-manipulation select-none " +
                "active:scale-[0.94] hover:-translate-y-1 " +
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
                (s.tone === "gold"
                  ? "border-gold/35 bg-gradient-to-b from-[oklch(0.22_0.06_88_/_0.8)] to-card/70 shadow-[0_8px_28px_-8px_oklch(0.78_0.15_92_/_0.35),inset_0_1px_0_oklch(0.78_0.15_92_/_0.25)] hover:border-gold/55 focus-visible:ring-gold"
                  : "border-emerald-core/35 bg-gradient-to-b from-[oklch(0.18_0.06_158_/_0.8)] to-card/70 shadow-[0_8px_28px_-8px_oklch(0.45_0.16_160_/_0.3),inset_0_1px_0_oklch(0.68_0.18_160_/_0.2)] hover:border-emerald-core/55 focus-visible:ring-emerald-core")
              }
            >
              {!reduced && t.shimmer && inView && (
                <motion.span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 -translate-x-full"
                  style={{
                    background:
                      s.tone === "gold"
                        ? "linear-gradient(110deg, transparent 30%, oklch(0.92 0.12 92 / 0.22) 50%, transparent 70%)"
                        : "linear-gradient(110deg, transparent 30%, oklch(0.85 0.16 160 / 0.22) 50%, transparent 70%)",
                  }}
                  initial={{ x: "-120%" }}
                  animate={{ x: "120%" }}
                  transition={{ duration: t.shimmerDuration, delay: 0.55, ease: "easeOut" }}
                />
              )}

              <motion.span
                aria-hidden
                variants={dot}
                className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full"
                style={{
                  background: s.tone === "gold" ? "var(--gold)" : "var(--emerald-glow)",
                  boxShadow:
                    s.tone === "gold"
                      ? "0 0 8px var(--gold), 0 0 16px oklch(0.78 0.15 92 / 0.4)"
                      : "0 0 8px var(--emerald-glow), 0 0 16px oklch(0.68 0.18 160 / 0.4)",
                }}
              />

              <motion.span
                aria-hidden
                variants={icon}
                className={
                  "mb-1.5 grid h-7 w-7 place-items-center rounded-lg border " +
                  (s.tone === "gold"
                    ? "border-gold/30 bg-gold/10 text-gold"
                    : "border-emerald-core/30 bg-emerald-core/10 text-emerald-glow")
                }
              >
                <s.Icon className="h-4 w-4" strokeWidth={2.2} />
              </motion.span>

              {isPending ? (
                <span
                  aria-hidden
                  data-testid={`stat-skeleton-${s.label.toLowerCase()}`}
                  className={
                    "my-1 h-[18px] w-10 rounded-md animate-pulse " +
                    (s.tone === "gold" ? "bg-gold/15" : "bg-emerald-core/15")
                  }
                />
              ) : (
                <p
                  data-testid={`stat-value-${s.label.toLowerCase()}`}
                  className={
                    "font-display text-[22px] font-black leading-none tabular-nums " +
                    (s.tone === "gold" ? "text-gold" : "text-pearl") +
                    (hasValue ? "" : " opacity-50")
                  }
                  style={{
                    textShadow: hasValue
                      ? s.tone === "gold"
                        ? "0 0 20px oklch(0.78 0.15 92 / 0.6)"
                        : "0 0 20px oklch(0.68 0.18 160 / 0.5)"
                      : undefined,
                  }}
                >
                  {displayValue}
                </p>
              )}

              <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist/80">
                {s.label}
              </p>

              <p
                className={
                  "mt-0.5 text-[10px] leading-tight " +
                  (s.tone === "gold" ? "text-gold/85" : "text-emerald-glow/80")
                }
              >
                {s.guide}
              </p>
            </Link>
          </motion.div>
        );
      })}
    </motion.section>
  );
}

export const GlobalProofTiles = memo(GlobalProofTilesImpl);
