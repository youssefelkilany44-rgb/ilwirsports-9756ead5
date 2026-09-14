/**
 * LANE B — Deterministic tournament bracket + fixture generation (pure).
 *
 * Bracket/playoff generation MUST be deterministic: seeded, same input →
 * same output. Seeding uses FNV-1a string hashing into mulberry32 — no
 * Math.random, no Date.now, no I/O anywhere in this module.
 *
 * Supports: single elimination (with byes + optional third-place playoff)
 * and round robin (circle method, home/away optional). Advancement derives
 * winners from reported results; ties in group play resolve by points, then
 * seed order (documented, deterministic — never random).
 */
export interface SeedEntry {
  id: string;
  name: string;
}

/** FNV-1a 32-bit hash — stable across runtimes for ASCII ids. */
export function hashSeed(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32 — tiny deterministic PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic shuffle: same (items, seed) → same order. Pure. */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const rand = mulberry32(hashSeed(seed));
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface BracketMatch {
  id: string;
  round: number;
  position: number;
  home_id: string | null;
  away_id: string | null;
  /** True when this slot is a first-round bye (single entrant advances). */
  bye: boolean;
}

export interface Bracket {
  kind: "single_elim";
  rounds: number;
  matches: BracketMatch[];
  thirdPlace: BracketMatch | null;
}

function nextPow2(n: number): number {
  if (n <= 1) return 1;
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/**
 * Round-one slot order for a knockout draw of `size` seeds (a power of two),
 * returned in ADJACENT-PAIR form: slot 2i plays slot 2i+1.
 *
 * `size = 8` → `[1, 8, 4, 5, 2, 7, 3, 6]`, i.e. 1v8, 4v5, 2v7, 3v6. That is the
 * standard bracket: the top seed meets the bottom seed, and the two halves of
 * the draw each contain one of the top two seeds. Seeds above the entrant count
 * are the byes, so the empty slots land beside the top seeds — a 5-team draw
 * byes seeds 1, 2 and 3 and plays 4v5.
 *
 * The database writer (`generateBracket` in tournaments.functions.ts) builds
 * its tree from adjacent pairs and wires `next_match_id` by slot parity, so it
 * needs exactly this shape. Pairing sequentially (1v2, 3v4) instead would hand
 * the bye to the WORST seed and make the top two seeds eliminate each other in
 * round one, which is not the draw the seeds promise.
 */
export function seededRoundOneSlots(size: number): number[] {
  if (size < 2) return [1];
  let order = [1];
  while (order.length < size) {
    // Mirror each seed about the middle of the doubled draw.
    const mirror = order.length * 2 + 1;
    const next: number[] = [];
    for (const s of order) next.push(s, mirror - s);
    order = next;
  }
  return order;
}

/**
 * The next registration seed: one past the highest already assigned.
 *
 * Seeds are registration order and double as the draw seed, so they must be
 * unique. Counting the teams instead would reuse a number the moment a
 * pre-bracket withdrawal deletes a row — two teams then render the same "#N"
 * and the draw order between them is decided by nothing.
 */
export function nextSeed(existing: ReadonlyArray<number | null | undefined>): number {
  let highest = 0;
  for (const raw of existing) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > highest) highest = n;
  }
  return highest + 1;
}

/**
 * Single-elimination bracket. Entrants are seeded: explicit seed order is
 * honoured when provided, otherwise the order is shuffled deterministically
 * from `seed`. Byes go to the top seeds first.
 */
export function generateSingleElim(
  entrants: readonly SeedEntry[],
  opts: { seed: string; seedOrder?: readonly string[]; thirdPlace?: boolean },
): Bracket {
  if (entrants.length < 2) throw new Error("Need at least 2 entrants");
  const ordered: SeedEntry[] =
    opts.seedOrder && opts.seedOrder.length === entrants.length
      ? [...entrants].sort((a, b) => opts.seedOrder!.indexOf(a.id) - opts.seedOrder!.indexOf(b.id))
      : seededShuffle(entrants, opts.seed);
  const size = nextPow2(ordered.length);
  const rounds = Math.log2(size);
  const matches: BracketMatch[] = [];
  let pos = 0;
  // Round 1 pairs top seed vs bottom seed (standard seeding).
  const round1: (SeedEntry | null)[] = [...ordered];
  while (round1.length < size) round1.push(null);
  for (let i = 0; i < size / 2; i++) {
    const home = round1[i];
    const away = round1[size - 1 - i];
    matches.push({
      id: `r1-m${i + 1}`,
      round: 1,
      position: pos++,
      home_id: home?.id ?? null,
      away_id: away?.id ?? null,
      bye: (home && !away) || (!home && away) ? true : false,
    });
  }
  // Later rounds: slots to be filled by advancement.
  let prevCount = size / 2;
  for (let r = 2; r <= rounds; r++) {
    const count = prevCount / 2;
    for (let i = 0; i < count; i++) {
      matches.push({
        id: `r${r}-m${i + 1}`,
        round: r,
        position: pos++,
        home_id: null,
        away_id: null,
        bye: false,
      });
    }
    prevCount = count;
  }
  const thirdPlace =
    opts.thirdPlace === true
      ? {
          id: "third-place",
          round: rounds,
          position: pos,
          home_id: null,
          away_id: null,
          bye: false,
        }
      : null;
  return { kind: "single_elim", rounds, matches, thirdPlace };
}

export interface RoundRobinFixture {
  id: string;
  round: number;
  home_id: string;
  away_id: string;
}

/**
 * Round-robin fixtures (circle method). Deterministic from (entrant ids,
 * seed): the initial order is the seeded shuffle, rotation is fixed.
 * Odd counts get a null (bye) that is dropped from output.
 */
export function generateRoundRobin(
  entrants: readonly SeedEntry[],
  opts: { seed: string; homeAndAway?: boolean },
): RoundRobinFixture[] {
  if (entrants.length < 2) throw new Error("Need at least 2 entrants");
  const ordered = seededShuffle(entrants, opts.seed).map((e) => e.id);
  const ids = ordered.length % 2 === 1 ? [...ordered, null] : [...ordered];
  const n = ids.length;
  const fixtures: RoundRobinFixture[] = [];
  const arr: (string | null)[] = [...ids];
  for (let round = 1; round < n; round++) {
    for (let i = 0; i < n / 2; i++) {
      const home = arr[i];
      const away = arr[n - 1 - i];
      if (home && away) {
        fixtures.push({ id: `rr-r${round}-m${i + 1}`, round, home_id: home, away_id: away });
      }
    }
    // Rotate all but the first.
    arr.splice(1, 0, arr.pop() as string | null);
  }
  if (opts.homeAndAway === true) {
    const second = fixtures.map((f, i) => ({
      id: `rr-r${f.round + n - 1}-m${i + 1}`,
      round: f.round + n - 1,
      home_id: f.away_id,
      away_id: f.home_id,
    }));
    return [...fixtures, ...second];
  }
  return fixtures;
}

export interface MatchResult {
  match_id: string;
  home_score: number;
  away_score: number;
}

/** Winner of a knockout match. Draws are impossible — returns null. */
export function knockoutWinner(
  match: BracketMatch,
  result: MatchResult | undefined,
): string | null {
  // A result from another match must never advance a team here. The server
  // persistence boundary can receive retried or stale submissions, so the
  // pure helper fails closed before selecting a winner.
  if (result && result.match_id !== match.id) return null;
  // Bye: the present entrant advances without playing.
  if (match.bye) return match.home_id ?? match.away_id;
  if (!result || !match.home_id || !match.away_id) return null;
  if (
    !Number.isInteger(result.home_score) ||
    !Number.isInteger(result.away_score) ||
    result.home_score < 0 ||
    result.away_score < 0
  ) {
    return null;
  }
  if (result.home_score === result.away_score) return null;
  return result.home_score > result.away_score ? match.home_id : match.away_id;
}

export interface GroupStanding {
  entrant_id: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points: number;
}

/** Round-robin table: 3 pts win / 1 draw. Tie-break: points, then seed order. */
export function groupStandings(
  entrantIds: readonly string[],
  fixtures: readonly RoundRobinFixture[],
  results: readonly MatchResult[],
  seedOrder: readonly string[],
): GroupStanding[] {
  const table = new Map<string, GroupStanding>();
  for (const id of entrantIds) {
    table.set(id, { entrant_id: id, played: 0, won: 0, drawn: 0, lost: 0, points: 0 });
  }
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  for (const r of results) {
    const f = byId.get(r.match_id);
    if (!f) continue;
    const home = table.get(f.home_id);
    const away = table.get(f.away_id);
    if (!home || !away) continue;
    home.played++;
    away.played++;
    if (r.home_score > r.away_score) {
      home.won++;
      away.lost++;
      home.points += 3;
    } else if (r.home_score < r.away_score) {
      away.won++;
      home.lost++;
      away.points += 3;
    } else {
      home.drawn++;
      away.drawn++;
      home.points += 1;
      away.points += 1;
    }
  }
  const order = new Map(seedOrder.map((id, i) => [id, i]));
  return [...table.values()].sort(
    (a, b) =>
      b.points - a.points || (order.get(a.entrant_id) ?? 0) - (order.get(b.entrant_id) ?? 0),
  );
}
