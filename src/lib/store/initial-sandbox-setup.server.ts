import { resolveHitpayCredentials, type HitpayEnv } from "@/lib/hitpay-mode";
import {
  initialSandboxSetupInput,
  initialSandboxAdoptionInput,
  type InitialSandboxSetupAccess,
} from "./initial-sandbox-setup";

type Rpc = (
  name: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: unknown }>;
interface Dependencies {
  assertAdmin(actor: string): Promise<void>;
  rpc: Rpc;
  env: HitpayEnv;
}

/** Do not shadow even a partial existing environment configuration. */
export function hasExistingSandboxEnvironment(env: HitpayEnv): boolean {
  return Object.entries(env).some(
    ([name, value]) =>
      /^HITPAY_(?:SANDBOX_|(?:API_KEY|SALT|WEBHOOK_SALT|STANDBY_SALT)(?:#\d+)?$)/.test(name) &&
      typeof value === "string" &&
      !!value.trim(),
  );
}

export async function initialSandboxSetupStatus(
  deps: Dependencies,
  actor: string,
): Promise<boolean> {
  await deps.assertAdmin(actor);
  if (hasExistingSandboxEnvironment(deps.env)) return false;
  const r = await deps.rpc("admin_initial_sandbox_setup_status_v1", { p_actor: actor });
  return !r.error && r.data === true;
}

export async function saveInitialSandboxSetup(
  deps: Dependencies,
  actor: string,
  raw: unknown,
): Promise<boolean> {
  await deps.assertAdmin(actor);
  const parsed = initialSandboxSetupInput.safeParse(raw);
  if (!parsed.success) throw Error("Enter a valid, distinct Sandbox API key and signing salt.");
  if (hasExistingSandboxEnvironment(deps.env)) throw Error("Initial Sandbox setup is unavailable.");
  return writePair(deps, actor, parsed.data);
}

/** Only an exact, coherent existing Sandbox pair may be copied. Never mix
 * aliases, infer a shared pair's mode, or replace a conflicting pair.
 * Endpoint-specific webhook salts remain in their existing environment.
 * This is not provider readiness or an authorization to activate payments.
 */
function existingSandboxPair(env: HitpayEnv) {
  const value = (name: string) => (env[name] ?? "").trim();
  const explicitKey = value("HITPAY_SANDBOX_API_KEY");
  const explicitSalt = value("HITPAY_SANDBOX_SALT");
  const sharedKey = value("HITPAY_API_KEY");
  const sharedSalt = value("HITPAY_SALT");
  const mode = value("HITPAY_MODE").toLowerCase();
  if (mode && mode !== "sandbox") return null;
  if (explicitKey || explicitSalt) {
    if (!explicitKey || !explicitSalt) return null;
    if (
      (sharedKey || sharedSalt) &&
      (sharedKey !== explicitKey || sharedSalt !== explicitSalt || mode !== "sandbox")
    )
      return null;
  } else if (!sharedKey || !sharedSalt || mode !== "sandbox") {
    return null;
  }
  const resolved = resolveHitpayCredentials("sandbox", env);
  if (!resolved.ok) return null;
  const standby = value("HITPAY_SANDBOX_STANDBY_SALT");
  // The canonical resolver does not use a shared standby alias; do not
  // silently resolve that ambiguity or change a historical verifier.
  if (value("HITPAY_STANDBY_SALT")) return null;
  const parsed = initialSandboxSetupInput.safeParse({
    api_key: resolved.apiKey,
    salt: resolved.salt,
    standby_salt: standby && standby !== resolved.salt ? standby : undefined,
  });
  if (!parsed.success) return null;
  const liveValues = [
    value("HITPAY_LIVE_API_KEY"),
    value("HITPAY_LIVE_SALT"),
    value("HITPAY_LIVE_STANDBY_SALT"),
    ...value("HITPAY_LIVE_WEBHOOK_SALT").split(/[\s,;]+/),
  ].filter(Boolean);
  if (
    [parsed.data.api_key, parsed.data.salt, parsed.data.standby_salt].some(
      (v) => v && liveValues.includes(v),
    )
  )
    return null;
  return parsed.data;
}

async function databaseAccess(
  deps: Dependencies,
  actor: string,
): Promise<"eligible" | "database_unavailable" | "not_eligible"> {
  try {
    const r = await deps.rpc("admin_initial_sandbox_setup_status_v1", { p_actor: actor });
    if (r.error || typeof r.data !== "boolean") return "database_unavailable";
    return r.data ? "eligible" : "not_eligible";
  } catch {
    return "database_unavailable";
  }
}

export async function inspectInitialSandboxSetup(
  deps: Dependencies,
  actor: string,
): Promise<InitialSandboxSetupAccess> {
  await deps.assertAdmin(actor);
  const access = await databaseAccess(deps, actor);
  if (access !== "eligible") return access;
  if (!hasExistingSandboxEnvironment(deps.env)) return "manual_ready";
  return existingSandboxPair(deps.env) ? "existing_environment_pair" : "environment_conflict";
}

export async function adoptInitialSandboxEnvironment(
  deps: Dependencies,
  actor: string,
  raw: unknown,
): Promise<boolean> {
  await deps.assertAdmin(actor);
  if (!initialSandboxAdoptionInput.safeParse(raw).success)
    throw Error("Exact Sandbox credential copy confirmation required.");
  const pair = existingSandboxPair(deps.env);
  if (!pair || (await databaseAccess(deps, actor)) !== "eligible")
    throw Error("Existing Sandbox credential copy is unavailable. Recheck configuration.");
  return writePair(deps, actor, pair);
}

async function writePair(
  deps: Dependencies,
  actor: string,
  pair: { api_key: string; salt: string; standby_salt?: string },
): Promise<boolean> {
  try {
    const r = await deps.rpc("admin_initial_sandbox_setup_v1", {
      p_actor: actor,
      p_api_key: pair.api_key,
      p_salt: pair.salt,
      p_standby_salt: pair.standby_salt ?? null,
    });
    if (!r.error && r.data === true) return true;
  } catch {
    // Do not expose provider, transport or DB error details from a secret write.
  }
  throw Error("Sandbox setup could not be saved. Refresh the stored status before retrying.");
}
