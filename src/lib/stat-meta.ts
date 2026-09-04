/**
 * Stat metadata — shared label / plain-English meaning / how-to-raise copy
 * for the 6 reputation axes (ATT/PAC/STA/ENG/DIS/IMM).
 *
 * Used by ReputationRadarHero so public-reputation payloads (which carry
 * only { key, value }) get the same human-readable copy as self insights.
 */

export type StatKey = "ATT" | "PAC" | "STA" | "ENG" | "DIS" | "IMM";

export const STAT_META: Record<StatKey, { label: string; meaning: string; raise: string }> = {
  ATT: {
    label: "Attack",
    meaning: "Your offensive presence — scoring moments, MVPs and standout plays.",
    raise: "Earn MVPs, host matches, collect positive ratings.",
  },
  PAC: {
    label: "Pace",
    meaning: "How active you are right now — sessions in the last 30 days.",
    raise: "Show up. Join or host a session this week.",
  },
  STA: {
    label: "Stamina",
    meaning: "Attendance ratio over 60 days — attended vs joined sessions.",
    raise: "Attend every session you join. Avoid drop-outs.",
  },
  ENG: {
    label: "Engagement",
    meaning: "Lifestyle engagement — prayers, missions, plan goals and shares.",
    raise: "Log prayers, complete weekly missions, share your sport.",
  },
  DIS: {
    label: "Discipline",
    meaning: "Reliability — punctuality, day streaks and zero no-shows.",
    raise: "Be on time, keep your daily streak alive, never no-show.",
  },
  IMM: {
    label: "Impact",
    meaning: "How much you grow the community — MVPs, hosting, referrals.",
    raise: "Host sessions, invite friends, win MVP awards.",
  },
};

export type RatedStat = {
  key: StatKey;
  value: number;
  label: string;
  meaning: string;
  raise: string;
  /** Optional richer how-string from the server (overrides the static raise). */
  how?: string;
  /** Optional tip string from the server. */
  tip?: string;
};

export function enrichStats(
  stats: Array<{
    key: StatKey | string;
    value: number;
    label?: string;
    tip?: string;
    how?: string;
  }>,
): RatedStat[] {
  return stats.map((s) => {
    const meta = STAT_META[s.key as StatKey] ?? {
      label: String(s.key),
      meaning: "",
      raise: "",
    };
    return {
      key: s.key as StatKey,
      value: s.value,
      label: s.label ?? meta.label,
      meaning: meta.meaning,
      raise: meta.raise,
      how: s.how,
      tip: s.tip,
    };
  });
}

/** FIFA-style overall — weighted blend favouring on-field stats slightly. */
export function computeOVR(stats: Array<{ key: StatKey | string; value: number }>): number {
  if (!stats.length) return 0;
  const W: Record<string, number> = { ATT: 1.1, PAC: 1.0, STA: 1.0, ENG: 0.9, DIS: 1.0, IMM: 1.0 };
  let num = 0,
    den = 0;
  for (const s of stats) {
    const w = W[s.key] ?? 1;
    num += s.value * w;
    den += w;
  }
  return Math.round(num / den);
}

export function ovrTier(ovr: number): { label: string; tone: "gold" | "emerald" | "mist" } {
  if (ovr >= 85) return { label: "Elite", tone: "gold" };
  if (ovr >= 70) return { label: "Strong", tone: "gold" };
  if (ovr >= 55) return { label: "Rising", tone: "emerald" };
  return { label: "Developing", tone: "mist" };
}

/** Color tone per value — strong stats glow gold, developing stats stay emerald. */
export function statTone(value: number): "gold" | "emerald" | "mist" {
  if (value >= 75) return "gold";
  if (value >= 50) return "emerald";
  return "mist";
}
