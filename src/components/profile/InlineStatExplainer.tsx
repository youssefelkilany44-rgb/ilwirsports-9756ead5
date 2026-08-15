import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronUp, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export type InlineStat = {
  key: string;
  label: string;
  value: number;
  tip?: string;
  how?: string;
};

type Props = {
  stat: InlineStat | null;
  onCollapse: () => void;
  className?: string;
  id?: string;
  isSelf?: boolean;
  playerName?: string;
};

function possessiveName(name?: string) {
  const safe = (name ?? "This player").trim() || "This player";
  return `${safe}'s`;
}

function personalize(text: string | undefined, isSelf: boolean, playerName?: string) {
  if (!text) return text;
  if (isSelf) return text;
  const owner = possessiveName(playerName);
  const subject = (playerName ?? "this player").trim() || "this player";
  return text
    .replace(/\bYour\b/g, owner)
    .replace(/\byour\b/g, owner)
    .replace(/\bYou\b/g, subject)
    .replace(/\byou\b/g, subject);
}

export function InlineStatExplainer({
  stat,
  onCollapse,
  className,
  id = "inline-stat-explainer",
  isSelf = true,
  playerName,
}: Props) {
  const { t } = useI18n();
  const reduced = useReducedMotion();

  return (
    <AnimatePresence initial={false} mode="wait">
      {stat && (
        <motion.div
          key={stat.key}
          id={id}
          role="region"
          aria-live="polite"
          aria-label={`${stat.label} ${t("profile.accessibility.explained")}`}
          initial={reduced ? false : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "rounded-2xl border border-gold/25 bg-background/45 p-4 shadow-[0_16px_44px_-28px_oklch(0.78_0.17_156/0.55)]",
            className,
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-gold">
                {stat.key} · {stat.label}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-pearl/90">
                {personalize(stat.tip, isSelf, playerName) ||
                  t("profile.radar.statGrowth")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <p
                className="font-display text-3xl font-black leading-none text-gold"
                style={{ textShadow: "0 0 18px oklch(0.78 0.17 156 / 0.45)" }}
              >
                {stat.value}
              </p>
              <button
                type="button"
                onClick={onCollapse}
                aria-label={t("profile.accessibility.collapseExplanation")}
                className="grid h-8 w-8 place-items-center rounded-full border border-border/60 bg-card/50 text-mist transition hover:text-pearl active:scale-[0.96]"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-emerald-core/25 bg-emerald-core/[0.06] p-3">
            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.22em] text-emerald-glow">
              <TrendingUp className="h-3 w-3" />
              {t("profile.radar.calculated")}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-mist">
              {personalize(stat.how, isSelf, playerName) ||
                (isSelf
                  ? t("profile.radar.selfGuidance")
                  : `${possessiveName(playerName)} stats grow from more sessions, reliable attendance, and community building.`)}
            </p>
          </div>

          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted/50" aria-hidden>
            <motion.div
              className="h-full"
              initial={reduced ? false : { width: 0 }}
              animate={{ width: `${Math.max(0, Math.min(100, stat.value))}%` }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              style={{ background: "linear-gradient(90deg, var(--emerald-glow), var(--gold))" }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
