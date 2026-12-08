// Pillar unlock rules. ONE config table; all numbers are expert-suggested
// starting values (8 Dec 2026) and live only here.
//
// Gates are AND: stat cutoff (when `stat` set) + validated session days + weekly
// streak. A stat alone never unlocks. Once earned a badge is stored permanently;
// only tier upgrades are re-evaluated, with a 7-day cooldown per pillar.
import { PILLARS_ENABLED, PILLAR_TIERS, type PillarId, type PillarTier } from "@/lib/pillars";

export type StatKey = "ATT" | "PAC" | "STA" | "ENG" | "DIS" | "IMM";
export type TierRule = { stat?: number; sessions: number; streakWeeks: number };
export type PillarRule = {
  /** FIFA stat gate. Omitted when the stat does not measure the pillar. */
  stat?: StatKey;
  tiers: Record<PillarTier, TierRule>;
  /** Hard blockers: tiers that need something the app cannot measure yet stay locked. */
  lockedTiers?: PillarTier[];
};

export const PILLAR_RULES: Record<PillarId, PillarRule> = {
  // ENG here = prayers/plan/shares/level, which is not leadership, so no stat gate.
  // Gold also needs host/coach endorsement, which the app does not have yet: gold stays locked.
  leadership: {
    tiers: {
      bronze: { sessions: 10, streakWeeks: 2 },
      silver: { sessions: 25, streakWeeks: 4 },
      gold: { sessions: 50, streakWeeks: 8 },
    },
    lockedTiers: ["gold"],
  },
  workrate: {
    stat: "STA", // 60d attended ratio + session endurance: a true workrate signal
    tiers: {
      bronze: { stat: 55, sessions: 8, streakWeeks: 2 },
      silver: { stat: 70, sessions: 20, streakWeeks: 4 },
      gold: { stat: 80, sessions: 40, streakWeeks: 8 },
    },
  },
  respect: {
    stat: "DIS", // punctuality, no-shows, streak. Also needs no conduct block (see evaluator input)
    tiers: {
      bronze: { stat: 60, sessions: 10, streakWeeks: 3 },
      silver: { stat: 75, sessions: 25, streakWeeks: 6 },
      gold: { stat: 85, sessions: 50, streakWeeks: 10 },
    },
  },
  // IMM cannot measure faith: attendance only.
  iman: {
    tiers: {
      bronze: { sessions: 10, streakWeeks: 2 },
      silver: { sessions: 25, streakWeeks: 4 },
      gold: { sessions: 50, streakWeeks: 8 },
    },
  },
  // Ikhlas has no badge/XP path (default disabled in pillars.ts); inert rule.
  ikhlas: {
    tiers: {
      bronze: { sessions: 10, streakWeeks: 2 },
      silver: { sessions: 25, streakWeeks: 4 },
      gold: { sessions: 50, streakWeeks: 8 },
    },
    lockedTiers: ["bronze", "silver", "gold"],
  },
};

export const TIER_COOLDOWN_DAYS = 7;

export type PillarInputs = {
  stats: Partial<Record<StatKey, number>>;
  /** Distinct calendar days (YYYY-MM-DD) with an attended validated session. */
  validatedDays: string[];
  /** Reference time (ms). */
  now: number;
  /** Respect blocker: conduct issue in the last 30 days (kicked, etc.). */
  conductBlocked: boolean;
  /** Existing earned tiers with earned_at (ISO). */
  earned: { pillar: PillarId; tier: PillarTier; earned_at: string }[];
};

/** ISO week key (Monday-start) for a YYYY-MM-DD day. */
export function weekIndex(day: string): number {
  const d = Date.parse(`${day}T00:00:00Z`);
  // 1970-01-05 is a Monday; floor to Monday-start week number.
  return Math.floor((d - Date.parse("1970-01-05T00:00:00Z")) / (7 * 86400_000));
}

/** Consecutive weeks with >=1 validated session, counted back from the latest of
 *  this week or last week (a streak is not broken until a full week is missed). */
export function streakWeeks(validatedDays: string[], now: number): number {
  const weeks = new Set(validatedDays.map(weekIndex));
  const todayWeek = weekIndex(new Date(now).toISOString().slice(0, 10));
  let w = weeks.has(todayWeek) ? todayWeek : todayWeek - 1;
  let n = 0;
  while (weeks.has(w)) {
    n++;
    w--;
  }
  return n;
}

export type PillarProgress = {
  pillar: PillarId;
  tier: PillarTier | null; // highest earned
  next: PillarTier | null;
  nextRule: TierRule | null;
  nextLocked: boolean;
  have: { stat?: number; sessions: number; streakWeeks: number };
  /** 0..100 toward the next tier (min over its gates). */
  pct: number;
};

function meets(rule: TierRule, statKey: StatKey | undefined, v: PillarInputs, sessions: number, weeks: number) {
  if (rule.stat !== undefined && statKey && (v.stats[statKey] ?? 0) < rule.stat) return false;
  return sessions >= rule.sessions && weeks >= rule.streakWeeks;
}

/** Pure evaluator: returns progress per enabled pillar and the tiers to newly award. */
export function evaluatePillars(input: PillarInputs) {
  const sessions = new Set(input.validatedDays).size; // 1 counted session per day
  const weeks = streakWeeks(input.validatedDays, input.now);
  const award: { pillar: PillarId; tier: PillarTier }[] = [];
  const progress: PillarProgress[] = [];

  for (const p of PILLARS_ENABLED) {
    const rule = PILLAR_RULES[p.id];
    const mine = input.earned.filter((e) => e.pillar === p.id);
    const have = new Set(mine.map((e) => e.tier));
    const highestIdx = PILLAR_TIERS.reduce((acc, t, i) => (have.has(t) ? i : acc), -1);
    const nextTier = PILLAR_TIERS[highestIdx + 1] ?? null;
    const lastEarnedMs = mine.reduce((m, e) => Math.max(m, Date.parse(e.earned_at)), 0);
    const cooled = !lastEarnedMs || input.now - lastEarnedMs >= TIER_COOLDOWN_DAYS * 86400_000;
    const nextRule = nextTier ? rule.tiers[nextTier] : null;
    const nextLocked = !!nextTier && !!rule.lockedTiers?.includes(nextTier);

    if (nextTier && nextRule && !nextLocked && cooled) {
      const conductOk = p.id !== "respect" || !input.conductBlocked;
      if (conductOk && meets(nextRule, rule.stat, input, sessions, weeks)) {
        award.push({ pillar: p.id, tier: nextTier }); // one tier per evaluation
      }
    }

    let pct = 100;
    if (nextRule) {
      const parts = [Math.min(1, sessions / nextRule.sessions), Math.min(1, weeks / nextRule.streakWeeks)];
      if (nextRule.stat !== undefined && rule.stat) parts.push(Math.min(1, (input.stats[rule.stat] ?? 0) / nextRule.stat));
      pct = Math.round(Math.min(...parts) * 100);
    }
    progress.push({
      pillar: p.id,
      tier: highestIdx >= 0 ? PILLAR_TIERS[highestIdx] : null,
      next: nextTier,
      nextRule,
      nextLocked,
      have: { stat: rule.stat ? input.stats[rule.stat] : undefined, sessions, streakWeeks: weeks },
      pct,
    });
  }
  return { award, progress };
}
