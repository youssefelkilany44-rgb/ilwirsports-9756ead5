/**
 * Spec 017 FR-017-25 — the app's 5-step session wizard (sessions.new.tsx:
 * Basics → Format → Sport → Community → Review) expressed as data, so the
 * MCP connector asks the host the SAME questions with the SAME choices and
 * never fills an answer on its own.
 *
 * `missingSteps()` returns, in wizard order, every question the host has not
 * answered yet, each with its allowed options. The connector must ask them
 * (one or a few at a time) before a preview can be produced.
 */
import { PLAY_FORMATS_BY_SPORT } from "@/lib/play-format";
import { perHeadCents, type FeeMode } from "@/lib/session-payment-rules";
import { defaultFormation, formationsFor } from "@/lib/lineup/formations";

/** 023 FR-011: only these sports get the "Teams & lineup" block. Other sports show nothing new. */
export const LINEUP_SPORTS = ["Football", "Futsal"] as const;
/** 023 FR-011: team counts the wizard offers. The default is 2. */
export const LINEUP_TEAM_COUNT_CHOICES = [
  { value: 2, label: "2 teams" },
  { value: 3, label: "3 teams" },
  { value: 4, label: "4 teams" },
] as const;
export const LINEUP_DEFAULT_TEAM_COUNT = 2;

export type LineupPlanInput = {
  sport: string | null;
  playFormat: string | undefined;
  /** Lineup on/off. Omitted means on (the FR-011 default). */
  enabled: boolean | undefined;
  teamCount: number | undefined;
  formation: string | undefined;
  teamNames: string[] | undefined;
};

export type LineupPlan =
  | {
      ok: false;
      code: "INVALID_TEAM_COUNT" | "INVALID_FORMATION" | "INVALID_TEAMS";
      message: string;
    }
  | {
      ok: true;
      applicable: boolean;
      enabled: boolean;
      teamCount: number;
      formation: string | null;
      teamNames: string[] | null;
    };

/**
 * Resolves the lineup the host asked for, with the FR-010/FR-011 defaults applied where the host said
 * nothing. Pure: no database, no server imports. A sport or format without formations gets
 * `applicable: false` (no lineup block), and an unknown formation or team count is refused before any
 * session is created.
 */
export function planLineup(input: LineupPlanInput): LineupPlan {
  const applicable =
    Boolean(input.sport) && (LINEUP_SPORTS as readonly string[]).includes(input.sport as string);
  if (!applicable) {
    return {
      ok: true,
      applicable: false,
      enabled: false,
      teamCount: LINEUP_DEFAULT_TEAM_COUNT,
      formation: null,
      teamNames: null,
    };
  }
  const enabled = input.enabled !== false;
  const teamCount = input.teamCount ?? LINEUP_DEFAULT_TEAM_COUNT;
  if (!Number.isInteger(teamCount) || teamCount < 2 || teamCount > 4) {
    return { ok: false, code: "INVALID_TEAM_COUNT", message: "Choose 2, 3 or 4 teams." };
  }
  if (input.teamNames && input.teamNames.length > teamCount) {
    return {
      ok: false,
      code: "INVALID_TEAMS",
      message: `You named ${input.teamNames.length} teams but chose ${teamCount}.`,
    };
  }
  const formations = formationsFor(input.sport, input.playFormat);
  const chosen = input.formation
    ? formations.find((f) => f.name.toLowerCase() === input.formation!.trim().toLowerCase())
    : formations[0];
  if (!chosen) {
    return {
      ok: false,
      code: "INVALID_FORMATION",
      message:
        `That formation does not fit ${input.sport} ${input.playFormat ?? ""}`.trim() +
        ". Call host_session_options for the choices.",
    };
  }
  return {
    ok: true,
    applicable: true,
    enabled,
    teamCount,
    formation: chosen.name,
    teamNames: input.teamNames && input.teamNames.length ? input.teamNames : null,
  };
}

/** One short line for the create summary, for example "Lineup on · 2 teams · 4-3-3". */
export function lineupSummaryLine(plan: Extract<LineupPlan, { ok: true }>): string {
  if (!plan.applicable) return "No lineup for this sport";
  if (!plan.enabled) return "Lineup off";
  return `Lineup on · ${plan.teamCount} teams · ${plan.formation}`;
}

/** The choices for the lineup block, read from formations.ts so the assistant offers only real shapes. */
export function lineupChoices() {
  return {
    applies_to: LINEUP_SPORTS,
    on_off: [
      { value: true, label: "On (default)" },
      { value: false, label: "Off" },
    ],
    team_counts: LINEUP_TEAM_COUNT_CHOICES,
    default_team_count: LINEUP_DEFAULT_TEAM_COUNT,
    by_format: LINEUP_SPORTS.flatMap((sport) =>
      (PLAY_FORMATS_BY_SPORT[sport] ?? []).map((format) => ({
        sport,
        format,
        default_formation: defaultFormation(sport, format)?.name ?? null,
        formations: formationsFor(sport, format).map((f) => f.name),
      })),
    ),
  };
}

export const GENDER_CHOICES = [
  { value: "mixed", label: "Mixed (everyone)" },
  { value: "men", label: "Men only" },
  { value: "women", label: "Women only" },
] as const;
export const FEE_CHOICES = [
  { value: "free", label: "Free" },
  { value: "fixed", label: "Fixed price per player (RM)" },
  { value: "split", label: "Split the total court cost equally" },
] as const;
export const VISIBILITY_CHOICES = [
  { value: "public", label: "Public — anyone can find it" },
  { value: "unlisted", label: "Unlisted — only people with the link" },
  { value: "club", label: "Club only — members of your club" },
  { value: "private", label: "Private invite" },
] as const;
export const SKILL_CHOICES = [
  { value: "any", label: "All levels" },
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "pro", label: "Pro" },
] as const;
export const VENUE_TYPE_CHOICES = [
  { value: "indoor", label: "Indoor" },
  { value: "outdoor", label: "Outdoor" },
] as const;
export const TEMPLATE_CHOICES = [
  { value: "casual", label: "Casual" },
  { value: "king_stay", label: "King Stay (winner stays on)" },
  { value: "league", label: "League" },
  { value: "mini_playoff", label: "Mini Playoff" },
] as const;
export const HOST_PLAYS_CHOICES = [
  { value: true, label: "Yes — count me in the roster (takes 1 spot)" },
  { value: false, label: "No — I'm organising only" },
] as const;

export type GuideAnswers = {
  title?: string;
  sport?: string;
  start_at?: string;
  end_at?: string;
  venue_confirmed?: boolean;
  venue_name?: string;
  lat?: number;
  lng?: number;
  venue_type?: string;
  capacity?: number;
  host_plays?: boolean;
  fee_mode?: string;
  fee_myr?: number;
  payment_qr_url?: string;
  gender?: string;
  min_skill?: string;
  visibility?: string;
  play_format?: string;
  game_template?: string;
};

export type GuideQuestion = {
  step: "Basics" | "Format" | "Sport" | "Community" | "Payment";
  field: string;
  ask: string;
  choices?: ReadonlyArray<{ value: unknown; label: string }>;
  how?: string;
};

export function missingSteps(a: GuideAnswers, sportName: string | null): GuideQuestion[] {
  const q: GuideQuestion[] = [];
  // Step 1 — Basics
  if (!a.title) q.push({ step: "Basics", field: "title", ask: "What should the session be called?" });
  if (!a.sport) q.push({ step: "Basics", field: "sport", ask: "Which sport?", how: "Call host_session_options for the full list." });
  if (!a.start_at) q.push({ step: "Basics", field: "start_at", ask: "What date and start time (Malaysia time)?" });
  if (!a.end_at) q.push({ step: "Basics", field: "end_at", ask: "What time does it end?" });
  if (!a.venue_confirmed || a.lat === undefined || a.lng === undefined || !a.venue_name) {
    q.push({
      step: "Basics",
      field: "venue",
      ask: "Where is it? I'll search the place — then please confirm 'Is this the location?'",
      how: "Use host_search_venue (and your own web search if needed), show the options with their map links, and only set venue_confirmed=true after the host says yes.",
    });
  }
  if (!a.venue_type) q.push({ step: "Basics", field: "venue_type", ask: "Indoor or outdoor?", choices: VENUE_TYPE_CHOICES });
  // Step 2 — Format
  if (!a.capacity) q.push({ step: "Format", field: "capacity", ask: "How many players in total (2–200)?" });
  if (a.host_plays === undefined) q.push({ step: "Format", field: "host_plays", ask: "Are you playing too?", choices: HOST_PLAYS_CHOICES });
  if (!a.fee_mode) q.push({ step: "Format", field: "fee_mode", ask: "Free or paid?", choices: FEE_CHOICES });
  if (a.fee_mode && a.fee_mode !== "free" && !(Number(a.fee_myr) > 0)) {
    q.push({
      step: "Payment",
      field: "fee_myr",
      ask: a.fee_mode === "split" ? "What is the TOTAL court cost in RM? (I'll split it per player.)" : "How much per player in RM?",
    });
  }
  if (a.fee_mode && a.fee_mode !== "free" && !a.payment_qr_url) {
    q.push({
      step: "Payment",
      field: "payment_qr_url",
      ask: "Paid sessions need your DuitNow QR so players can pay you. Please send a screenshot of your DuitNow / bank QR.",
      how: "Pass the image URL to host_upload_payment_qr, show the verified merchant name, then use its payment_qr_url.",
    });
  }
  // Step 3 — Sport specifics
  const formats = sportName ? PLAY_FORMATS_BY_SPORT[sportName] : undefined;
  if (formats && !a.play_format) {
    q.push({ step: "Sport", field: "play_format", ask: `Which ${sportName} format?`, choices: formats.map((f) => ({ value: f, label: f })) });
  }
  if (!a.game_template) q.push({ step: "Sport", field: "game_template", ask: "Match style?", choices: TEMPLATE_CHOICES });
  // Step 4 — Community
  if (!a.gender) q.push({ step: "Community", field: "gender", ask: "Who can join?", choices: GENDER_CHOICES });
  if (!a.min_skill) q.push({ step: "Community", field: "min_skill", ask: "Skill level?", choices: SKILL_CHOICES });
  if (!a.visibility) q.push({ step: "Community", field: "visibility", ask: "Who can see it?", choices: VISIBILITY_CHOICES });
  return q;
}

/** App wizard mapping (sessions.new.tsx:416): men→male, women→female, mixed→any. */
export function genderToDb(g: string | undefined): "male" | "female" | "any" {
  return g === "men" ? "male" : g === "women" ? "female" : "any";
}

/** Per-player fee in sen — the app's own perHeadCents (split rounds UP). */
export function perPlayerCents(mode: string | undefined, feeMyr: number | undefined, capacity: number): number {
  const m = (mode === "split" || mode === "fixed" ? mode : "free") as FeeMode;
  return perHeadCents(m, Math.round((feeMyr ?? 0) * 100), capacity);
}
