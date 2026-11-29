import type { HitpayMode } from "@/lib/hitpay-mode";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Optional actor-scoped allowlist for Sandbox membership checkout.
 * - In `live` mode, every authenticated member is eligible.
 * - In `sandbox` mode, when `ILWIR_MEMBERSHIP_SANDBOX_ACTORS` is configured with
 *   comma-separated user UUIDs, only those designated test actors may start
 *   Sandbox membership checkout. When unset or `"*"`, any authenticated actor
 *   may exercise Sandbox checkout (R136 SQL fences still block Live tier leaks).
 */
export function isMembershipSandboxActorAllowed(
  userId: string,
  mode: HitpayMode,
  allowlistEnv = process.env.ILWIR_MEMBERSHIP_SANDBOX_ACTORS ?? "",
): boolean {
  if (!UUID_RE.test(userId)) return false;
  if (mode === "live") return true;
  const trimmed = allowlistEnv.trim();
  if (!trimmed || trimmed === "*") return true;
  const allowed = trimmed
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => UUID_RE.test(entry));
  if (allowed.length === 0) return false;
  return allowed.includes(userId.toLowerCase());
}
