/**
 * LANE B — Flex League participant journey (pure state machine, no I/O).
 *
 * Full journey: discover → what-is-flex → sport → city → season/dates →
 * singles/doubles → level/division → eligibility → capacity → entry fee →
 * join → payment(pending) → confirmation → placement → dashboard →
 * opponents → propose/arrange → notify → schedule/reschedule → play →
 * report → opponent-confirm → dispute path → standings → completion →
 * playoffs/finals → archive/honours.
 *
 * Edge cases handled as first-class transitions (never dead ends):
 * opponent unavailable, reschedule, deadline, no-show, walkover, dispute,
 * cancellation, incomplete season, match expiry, duplicate result,
 * disagreement.
 *
 * UI guidance encoded: each state names its ONE dominant action so screens
 * stay one-decision (mobile-first 375px).
 */
export type FlexStage =
  | "discover"
  | "what_is_flex"
  | "pick_sport"
  | "pick_city"
  | "pick_season"
  | "pick_mode"
  | "pick_level"
  | "eligibility"
  | "capacity_check"
  | "fee_review"
  | "join_pending_payment"
  | "confirmed"
  | "placed"
  | "dashboard"
  | "opponents"
  | "proposing"
  | "scheduled"
  | "rescheduling"
  | "played_unreported"
  | "reported_awaiting_confirm"
  | "disputed"
  | "standings"
  | "completed"
  | "playoffs"
  | "archived";

export type FlexEvent =
  | "next"
  | "back"
  | "eligible"
  | "ineligible"
  | "capacity_available"
  | "capacity_full"
  | "fee_accepted"
  | "fee_free"
  | "payment_confirmed"
  | "payment_failed"
  | "payment_expired"
  | "placed_in_division"
  | "challenge_opponent"
  | "opponent_unavailable"
  | "proposed_time"
  | "opponent_accepted"
  | "request_reschedule"
  | "reschedule_accepted"
  | "deadline_passed"
  | "match_played"
  | "result_reported"
  | "opponent_confirmed"
  | "result_disputed"
  | "duplicate_result"
  | "results_disagree"
  | "dispute_resolved"
  | "opponent_no_show"
  | "walkover_awarded"
  | "match_expired"
  | "entry_cancelled"
  | "season_incomplete"
  | "season_completed"
  | "playoffs_ready"
  | "finals_decided"
  | "archive";

interface Transition {
  from: FlexStage;
  on: FlexEvent;
  to: FlexStage;
}

const T: Transition[] = [
  { from: "discover", on: "next", to: "what_is_flex" },
  { from: "what_is_flex", on: "next", to: "pick_sport" },
  { from: "what_is_flex", on: "back", to: "discover" },
  { from: "pick_sport", on: "next", to: "pick_city" },
  { from: "pick_sport", on: "back", to: "what_is_flex" },
  { from: "pick_city", on: "next", to: "pick_season" },
  { from: "pick_city", on: "back", to: "pick_sport" },
  { from: "pick_season", on: "next", to: "pick_mode" },
  { from: "pick_season", on: "back", to: "pick_city" },
  { from: "pick_mode", on: "next", to: "pick_level" },
  { from: "pick_mode", on: "back", to: "pick_season" },
  { from: "pick_level", on: "next", to: "eligibility" },
  { from: "pick_level", on: "back", to: "pick_mode" },
  { from: "eligibility", on: "eligible", to: "capacity_check" },
  { from: "eligibility", on: "ineligible", to: "pick_level" },
  { from: "capacity_check", on: "capacity_available", to: "fee_review" },
  { from: "capacity_check", on: "capacity_full", to: "pick_season" },
  { from: "fee_review", on: "fee_accepted", to: "join_pending_payment" },
  { from: "fee_review", on: "fee_free", to: "confirmed" },
  { from: "fee_review", on: "back", to: "capacity_check" },
  // Payment discipline: failure/expiry return to fee review; never forward.
  { from: "join_pending_payment", on: "payment_confirmed", to: "confirmed" },
  { from: "join_pending_payment", on: "payment_failed", to: "fee_review" },
  { from: "join_pending_payment", on: "payment_expired", to: "fee_review" },
  { from: "join_pending_payment", on: "entry_cancelled", to: "fee_review" },
  { from: "confirmed", on: "placed_in_division", to: "placed" },
  { from: "placed", on: "next", to: "dashboard" },
  { from: "dashboard", on: "challenge_opponent", to: "opponents" },
  { from: "dashboard", on: "season_completed", to: "completed" },
  { from: "dashboard", on: "season_incomplete", to: "completed" },
  { from: "opponents", on: "challenge_opponent", to: "proposing" },
  { from: "opponents", on: "back", to: "dashboard" },
  // Opponent unavailable is a loop back to the list, never a dead end.
  { from: "proposing", on: "opponent_unavailable", to: "opponents" },
  { from: "proposing", on: "proposed_time", to: "proposing" },
  { from: "proposing", on: "opponent_accepted", to: "scheduled" },
  { from: "proposing", on: "deadline_passed", to: "opponents" },
  { from: "proposing", on: "match_expired", to: "opponents" },
  { from: "scheduled", on: "request_reschedule", to: "rescheduling" },
  { from: "scheduled", on: "match_played", to: "played_unreported" },
  { from: "scheduled", on: "opponent_no_show", to: "played_unreported" },
  { from: "scheduled", on: "match_expired", to: "opponents" },
  { from: "scheduled", on: "deadline_passed", to: "opponents" },
  { from: "rescheduling", on: "reschedule_accepted", to: "scheduled" },
  { from: "rescheduling", on: "opponent_unavailable", to: "opponents" },
  { from: "rescheduling", on: "deadline_passed", to: "opponents" },
  { from: "played_unreported", on: "result_reported", to: "reported_awaiting_confirm" },
  { from: "played_unreported", on: "opponent_no_show", to: "reported_awaiting_confirm" },
  { from: "reported_awaiting_confirm", on: "opponent_confirmed", to: "standings" },
  { from: "reported_awaiting_confirm", on: "results_disagree", to: "disputed" },
  { from: "reported_awaiting_confirm", on: "result_disputed", to: "disputed" },
  // Duplicate result submission is absorbed, not double-counted.
  { from: "reported_awaiting_confirm", on: "duplicate_result", to: "reported_awaiting_confirm" },
  { from: "reported_awaiting_confirm", on: "walkover_awarded", to: "standings" },
  { from: "disputed", on: "dispute_resolved", to: "standings" },
  { from: "disputed", on: "walkover_awarded", to: "standings" },
  { from: "standings", on: "challenge_opponent", to: "opponents" },
  { from: "standings", on: "season_completed", to: "completed" },
  { from: "standings", on: "season_incomplete", to: "completed" },
  { from: "completed", on: "playoffs_ready", to: "playoffs" },
  { from: "completed", on: "archive", to: "archived" },
  { from: "playoffs", on: "finals_decided", to: "completed" },
];

/** Next stage, or null when the event is illegal in this stage. */
export function flexNext(stage: FlexStage, event: FlexEvent): FlexStage | null {
  return T.find((t) => t.from === stage && t.on === event)?.to ?? null;
}

/** Events the UI may offer in a stage (drives one-action screens). */
export function flexAvailable(stage: FlexStage): FlexEvent[] {
  return T.filter((t) => t.from === stage).map((t) => t.on);
}

/** One dominant action per decision screen (mobile-first). */
export const FLEX_DOMINANT_ACTION: Record<FlexStage, string> = {
  discover: "Browse Flex leagues",
  what_is_flex: "How Flex works — continue",
  pick_sport: "Choose a sport",
  pick_city: "Choose a city",
  pick_season: "Choose a season",
  pick_mode: "Singles or doubles",
  pick_level: "Choose your level",
  eligibility: "Check eligibility",
  capacity_check: "Checking space",
  fee_review: "Pay entry fee",
  join_pending_payment: "Complete payment",
  confirmed: "View confirmation",
  placed: "See your division",
  dashboard: "Challenge an opponent",
  opponents: "Pick an opponent",
  proposing: "Propose a time",
  scheduled: "Play your match",
  rescheduling: "Agree a new time",
  played_unreported: "Report the result",
  reported_awaiting_confirm: "Waiting for opponent",
  disputed: "Dispute under review",
  standings: "View standings",
  completed: "Season complete",
  playoffs: "Playoff bracket",
  archived: "Honours",
};

/** Racket sports the Flex product supports (schema-open: extras allowed). */
export const FLEX_SPORTS = ["padel", "pickleball", "tennis", "badminton"] as const;
export type FlexSport = (typeof FLEX_SPORTS)[number];

export function isFlexSport(value: unknown): boolean {
  return (
    typeof value === "string" && (FLEX_SPORTS as readonly string[]).includes(value.toLowerCase())
  );
}
