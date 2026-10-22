/**
 * 022 / lane LG / T038 — the lane self-audit closes out the one duplicate
 * system the spec names: the `flex-journey.ts` stage machine.
 *
 * Spec backlog #2 and spec.md "Remove dead and duplicate systems found in this
 * spec: `flex-journey.ts` unused stages" both point here, and both give the
 * same two options: wire it, or delete the unused parts.
 *
 * Wiring was considered and rejected, and the reasons are worth writing down,
 * because they are the reasons the module is being deleted rather than fixed:
 *
 *  1. IT HAS NO PRODUCTION CONSUMER. Nothing in `src/` imported the machine —
 *     only `src/test/laneb-flex-journey.test.ts` did. A pure model with no
 *     caller is not a system, it is a specimen.
 *
 *  2. IT DUPLICATES STATE THE DATABASE ALREADY OWNS. The authoritative
 *     lifecycle is `flex_matches.status` (proposed → accepted → attended →
 *     reported → confirmed | disputed) plus `flex_match_results.status`
 *     (pending_confirm → confirmed | disputed) plus the two scan columns. A
 *     client-side stage machine mirroring those is a second source of truth
 *     by construction.
 *
 *  3. IT HAS ALREADY DRIFTED, IN FOUR PLACES THIS LANE CAN NAME. All four
 *     were built or verified in T030/T035/T036/T039 and none of them reached
 *     the model:
 *       - the QR ceremony. "No scan — no score" is a hard server gate
 *         (`reportFlexResult` refuses a match that is not `attended`, then
 *         refuses again unless BOTH scan columns are set). The model goes
 *         `match_played` straight to `played_unreported`.
 *       - the walkover. `reportFlexWalkover` is a one-sided claim with a 48 h
 *         dispute window. The model's `opponent_no_show` lands on
 *         `played_unreported`, i.e. before any report exists.
 *       - the auto-confirm. `autoConfirmStaleFlexResults` settles a stale
 *         result as `auto_confirmed`. The model has no such event, so
 *         `reported_awaiting_confirm` could only ever be resolved by a human.
 *       - the reschedule cap. `rescheduleFlexMatch` allows two. The model's
 *         `rescheduling` state carries no counter, so it cannot refuse a third.
 *
 * So the unused parts go, and the parts that ARE used stay: `FLEX_SPORTS` and
 * `isFlexSport` are imported by `src/routes/admin.competitions.new.tsx`.
 *
 * Evidence class: LOCAL_TESTED.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const REPO = join(__dirname, "..", "..");
const JOURNEY = join(REPO, "src/lib/flex-journey.ts");

const journeySrc = readFileSync(JOURNEY, "utf8");
/** Comments stripped — a word in a comment must never satisfy an assertion. */
const JOURNEY_CODE = journeySrc.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");

/** Every .ts/.tsx under src/, so an import cannot hide in a folder we forgot. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (/\.tsx?$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const SRC_FILES = sourceFiles(join(REPO, "src"));

describe("T038 the stage machine is gone, and stays gone", () => {
  it("src/lib/flex-journey.ts no longer carries a transition model", () => {
    // The four public symbols of the machine.
    for (const symbol of [
      "export function flexNext",
      "export function flexAvailable",
      "export const FLEX_DOMINANT_ACTION",
      "export type FlexStage",
      "export type FlexEvent",
    ]) {
      expect(JOURNEY_CODE, `${symbol} must be gone from flex-journey.ts`).not.toContain(symbol);
    }
    // …and the transition table itself, which is the part that drifts.
    expect(JOURNEY_CODE).not.toMatch(/const T: Transition\[\]/);
    expect(JOURNEY_CODE).not.toMatch(/interface Transition/);
  });

  it("no file under src/ imports the machine — it cannot come back silently", () => {
    // A re-added model that nobody imports is exactly the state this task
    // closes, so the guard is on the import, not on the symbol.
    for (const file of SRC_FILES) {
      const src = readFileSync(file, "utf8");
      const importMatch = /import\s*\{([^}]*)\}\s*from\s*["']@\/lib\/flex-journey["']/.exec(src);
      if (!importMatch) continue;
      const imported = importMatch[1]
        .split(",")
        .map((s) => s.replace(/^type\s+/, "").trim())
        .filter(Boolean);
      for (const name of imported) {
        expect(
          ["FLEX_SPORTS", "isFlexSport", "FlexSport"],
          `${file} imports ${name} from flex-journey — the machine is deleted`,
        ).toContain(name);
      }
    }
  });

  it("the sports list it is still imported for survives", () => {
    // The one live consumer, unchanged.
    const adminNew = readFileSync(join(REPO, "src/routes/admin.competitions.new.tsx"), "utf8");
    expect(adminNew).toContain('import { FLEX_SPORTS } from "@/lib/flex-journey"');
    // And the values it offers an organizer drawing a new competition.
    expect(adminNew).toMatch(/FLEX_SPORTS,\s*"football",\s*"futsal",\s*"basketball"/);
  });
});

describe("T038 what the sports list still guarantees", () => {
  it("keeps exactly the four racket sports the Flex product supports", async () => {
    const mod = await import("@/lib/flex-journey");
    expect([...(mod as any).FLEX_SPORTS]).toEqual(["padel", "pickleball", "tennis", "badminton"]);
  });

  it("recognises a racket sport case-insensitively and refuses anything else", async () => {
    const mod = await import("@/lib/flex-journey");
    const isFlexSport = (mod as any).isFlexSport as (v: unknown) => boolean;
    expect(isFlexSport("padel")).toBe(true);
    expect(isFlexSport("PADEL")).toBe(true);
    expect(isFlexSport("chess")).toBe(false);
    expect(isFlexSport(42)).toBe(false);
    expect(isFlexSport(null)).toBe(false);
  });
});

describe("T038 the four drifts that justified the deletion are pinned on the real flow", () => {
  // Each of these is a rule the model could not express. They are asserted
  // against the server that enforces them, so the record of WHY the machine
  // was deleted cannot go quiet — and so a future "let's just re-add the
  // model" has to answer them first.
  const flex = readFileSync(join(REPO, "src/lib/flex-leagues.functions.ts"), "utf8");

  it("1. the QR ceremony gates every score, and the model had no state for it", () => {
    expect(flex).toContain('throw new Error("attendance_required")');
    expect(flex).toContain('throw new Error("scan_required")');
    expect(flex).toContain("side_a_scanned_at");
    expect(flex).toContain("side_b_scanned_at");
  });

  it("2. a walkover is a one-sided report with a 48 h dispute window", () => {
    expect(flex).toContain("FLEX_WALKOVER_FORMAT");
    expect(flex).toContain("FLEX_WALKOVER_DISPUTE_WINDOW_MS");
    expect(flex).toContain("walkover_dispute_window_closed");
  });

  it("3. a stale result settles itself as auto_confirmed, with no human in the loop", () => {
    expect(flex).toContain("runAutoConfirmStaleFlexResults");
    expect(flex).toContain("auto_confirmed");
  });

  it("4. a reschedule is capped, and the model's rescheduling state carries no counter", () => {
    expect(flex).toContain("export const FLEX_MAX_RESCHEDULES = 2;");
    expect(flex).toContain("rescheduleFlexMatch");
  });
});

describe("T038 the dead exports the sweep found are gone", () => {
  // A self-audit that reports a finding and leaves it in place is a self-audit
  // that has to be run again. These three had no reference anywhere in src/.
  const flex = readFileSync(join(REPO, "src/lib/flex-leagues.functions.ts"), "utf8");
  const honours = readFileSync(join(REPO, "src/lib/honours-code.ts"), "utf8");

  it("KNOWN_TENNIS_DIV_CODES is deleted — an alias for a list nothing read", () => {
    // It aliased DIV_CODES, which the D-042 fix had already stopped using:
    // division codes are per league and validated against league_divisions.
    expect(flex).not.toContain("KNOWN_TENNIS_DIV_CODES");
    expect(flex).not.toContain("const DIV_CODES");
    // The validation that replaced it is still there.
    expect(flex).toContain('z.string().trim().regex(/^[A-Za-z0-9_-]{1,24}$/, "invalid division code")');
  });

  it("two constants that were only ever used inside their own module are module-local", () => {
    // Still used, no longer part of the public surface.
    expect(flex).toContain("const FLEX_HITPAY_USE_CHECKOUT_MESSAGE =");
    expect(flex).not.toContain("export const FLEX_HITPAY_USE_CHECKOUT_MESSAGE");
    expect(honours).toContain('const HONOURS_CODE_VERSION = "v1";');
    expect(honours).not.toContain("export const HONOURS_CODE_VERSION");
    expect(honours).toContain("export const HONOURS_CODE_LS_KEY");
  });
});

describe("T038 what the sweep found and deliberately did NOT delete", () => {
  // Unwired is not the same as dead. These two server functions have no
  // caller, but they are thin, authorised wrappers over unit-proven logic
  // (`src/lib/club-league-entry.ts`, covered by club-league-entry.test.ts):
  // adding a second club team to a season, and withdrawing one. Removing
  // working server capability because the console has not caught up is a
  // product decision, not an audit one — so it is recorded instead.
  const leagues = readFileSync(join(REPO, "src/lib/leagues.functions.ts"), "utf8");

  it("addClubTeamToLeagueSeason and withdrawClubTeamFromLeagueSeason still exist, unwired", () => {
    expect(leagues).toContain("export const addClubTeamToLeagueSeason = createServerFn");
    expect(leagues).toContain("export const withdrawClubTeamFromLeagueSeason = createServerFn");
    // …and the logic they wrap is still proven, so the gap is UI-only.
    const entry = readFileSync(join(REPO, "src/lib/club-league-entry.ts"), "utf8");
    expect(entry).toContain("export async function addClubTeam");
    expect(entry).toContain("export async function withdrawClubTeam");
  });
});

