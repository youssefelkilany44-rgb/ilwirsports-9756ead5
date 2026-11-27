import type { HitpayEnv } from "@/lib/hitpay-mode";
import { initialSandboxSetupInput } from "./initial-sandbox-setup";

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
  const r = await deps.rpc("admin_initial_sandbox_setup_v1", {
    p_actor: actor,
    p_api_key: parsed.data.api_key,
    p_salt: parsed.data.salt,
    p_standby_salt: parsed.data.standby_salt ?? null,
  });
  if (r.error || r.data !== true)
    throw Error("Sandbox setup could not be saved. Refresh the stored status before retrying.");
  return true;
}
