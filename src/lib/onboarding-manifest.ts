/**
 * Canonical ILWIR onboarding flow manifest.
 * Single source of truth used by:
 *  - src/routes/onboarding.tsx (the wizard)
 *  - src/routes/admin.analytics.tsx (funnel view)
 *
 * DO NOT hard-code step arrays elsewhere. Import from here.
 */

export const ONBOARDING_VERSION = "v6.2026-06" as const;

export type OnboardingStepKey =
  | "welcome"
  | "sport_gender_phone"
  | "skill_level"
  | "position"
  | "identity_jersey"
  | "review_finish";

export interface OnboardingStep {
  index: number; // 0-based wizard index
  key: OnboardingStepKey;
  founderLabel: string; // admin/founder facing
  playerLabel: string; // player facing (may match)
  required: boolean;
  requiredFields: string[]; // profile / picked fields
  telemetryEvents: string[]; // events emitted while on this step
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    index: 0,
    key: "welcome",
    founderLabel: "Welcome",
    playerLabel: "Welcome",
    required: true,
    requiredFields: [],
    telemetryEvents: ["onboarding_step_viewed"],
  },
  {
    index: 1,
    key: "sport_gender_phone",
    founderLabel: "Sport, gender & phone",
    playerLabel: "Sport, gender & phone",
    required: true,
    requiredFields: ["sports", "gender", "phone"],
    telemetryEvents: [
      "onboarding_step_viewed",
      "onboarding_sports_shown",
      "onboarding_sport_selected",
      "onboarding_sport_deselected",
    ],
  },
  {
    index: 2,
    key: "skill_level",
    founderLabel: "Skill level",
    playerLabel: "Skill level",
    required: true,
    requiredFields: ["skill"],
    telemetryEvents: ["onboarding_step_viewed"],
  },
  {
    index: 3,
    key: "position",
    founderLabel: "Position",
    playerLabel: "Position",
    required: false,
    requiredFields: [],
    telemetryEvents: ["onboarding_step_viewed"],
  },
  {
    index: 4,
    key: "identity_jersey",
    founderLabel: "Identity & jersey size",
    playerLabel: "Identity & jersey size",
    required: true,
    requiredFields: ["size"],
    telemetryEvents: ["onboarding_step_viewed"],
  },
  {
    index: 5,
    key: "review_finish",
    founderLabel: "Review & finish",
    playerLabel: "Review & finish",
    required: true,
    requiredFields: [],
    telemetryEvents: ["onboarding_step_viewed", "onboarding_completed"],
  },
] as const;

export const ONBOARDING_TOTAL_STEPS = ONBOARDING_STEPS.length;

/**
 * Profile completion is an OUTCOME, not a wizard step. Rendered separately
 * on admin surfaces from `profiles.onboarded = true` — never from browser
 * telemetry.
 */
export const ONBOARDING_OUTCOME = {
  key: "profile_onboarded" as const,
  founderLabel: "Profile completed",
  source: "profiles.onboarded" as const,
} as const;

export function getStepByIndex(idx: number): OnboardingStep | undefined {
  return ONBOARDING_STEPS.find((s) => s.index === idx);
}
