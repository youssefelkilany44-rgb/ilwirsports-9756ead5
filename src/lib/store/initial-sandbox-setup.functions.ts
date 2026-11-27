import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { initialSandboxSetupInput } from "./initial-sandbox-setup";

async function dependencies() {
  const { assertAdmin } = await import("@/lib/require-admin.server");
  const { supabaseRuntimeDb } = await import("@/lib/hitpay-runtime.server");
  return {
    assertAdmin,
    rpc: (name: string, args: Record<string, unknown>) => supabaseRuntimeDb().rpc(name, args),
    env: process.env,
  };
}

export const getInitialSandboxSetupStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { initialSandboxSetupStatus } = await import("./initial-sandbox-setup.server");
    return initialSandboxSetupStatus(await dependencies(), context.userId);
  });

export const saveInitialSandboxCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => {
    const parsed = initialSandboxSetupInput.safeParse(raw);
    if (!parsed.success) throw Error("Enter a valid, distinct Sandbox API key and signing salt.");
    return parsed.data;
  })
  .handler(async ({ context, data }) => {
    const { saveInitialSandboxSetup } = await import("./initial-sandbox-setup.server");
    return saveInitialSandboxSetup(await dependencies(), context.userId, data);
  });
