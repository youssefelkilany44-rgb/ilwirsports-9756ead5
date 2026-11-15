/**
 * Guest discovery is public. Hosted sessions require a confirmed user.
 * The auth boot watchdog is not proof of sign-out: never render a zero-count
 * hosting map or redirect an account whose session is still resolving.
 */
export type HostingMapAccess = "public" | "checking" | "authorized" | "sign-in";

export function resolveHostingMapAccess(
  mode: "discover" | "hosting",
  userId: string | null | undefined,
  authConfirmed: boolean,
): HostingMapAccess {
  if (mode === "discover") return "public";
  if (userId) return "authorized";
  return authConfirmed ? "sign-in" : "checking";
}
