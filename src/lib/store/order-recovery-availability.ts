/** Read-only, authenticated detail projection. Never an authorization token. */
export type RecoveryAvailability = "eligible" | "none" | "unavailable";
export type OrderRecoveryAvailability = {
  competition: RecoveryAvailability;
  license: RecoveryAvailability;
};
