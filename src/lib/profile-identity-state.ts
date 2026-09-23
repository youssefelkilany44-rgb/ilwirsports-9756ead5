/**
 * RT-04 — profile identity resolution.
 *
 * AUTH_LOADING (including the 900ms boot / 1200ms watchdog timeouts, which
 * manufacture "not loading" out of "still unknown") must never manufacture a
 * player identity: no username, no "Rookie", no LV1, no 0 XP. Until the auth
 * client actually answers AND a user exists AND the identity query settles,
 * /profile renders a neutral skeleton. A confirmed signed-out visitor gets a
 * sign-in prompt — never a default identity.
 */
export type ProfileIdentityState = "pending" | "signed-out" | "ready";

export function resolveProfileIdentityState(input: {
  authConfirmed: boolean;
  userId: string | null | undefined;
  identityLoading: boolean;
}): ProfileIdentityState {
  if (!input.authConfirmed) return "pending";
  if (!input.userId) return "signed-out";
  if (input.identityLoading) return "pending";
  return "ready";
}
