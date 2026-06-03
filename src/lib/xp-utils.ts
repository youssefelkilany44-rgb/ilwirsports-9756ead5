// Single source of truth for XP -> level math.
// Keep this in sync across profile, rewards, and athlete-stats surfaces.
export function levelFromXp(xp: number) {
  let level = 1, need = 200, acc = 0;
  const safe = Math.max(0, xp | 0);
  while (acc + need <= safe) { acc += need; level += 1; need = Math.round(need * 1.25); }
  return { level, xpIntoLevel: safe - acc, xpForNext: need };
}
