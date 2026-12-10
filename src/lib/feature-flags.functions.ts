/**
 * 022 / lane ADM / T072 (FR-032) — feature flags move to a server function.
 *
 * The admin features page wrote `feature_flags` with the BROWSER client:
 *
 *   await supabase.from("feature_flags").upsert({ key, enabled, ... })
 *
 * That makes the browser the authority for a switch that changes what every
 * member sees. Whatever RLS happens to allow at the time is the only gate, there
 * is no audit row, and `updated_by` was filled from a client-side user id.
 *
 * One server function now owns the write: it authenticates, re-checks the admin
 * role with the database (`has_role`), writes with the service role, and records
 * who changed what in `store_audit_log` before returning. The page keeps its
 * optimistic UI but cannot change a flag by itself.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const FlagPatch = z.object({
  key: z.string().min(1).max(64),
  enabled: z.boolean().optional(),
  status: z.enum(["coming_soon", "maintenance"]).optional(),
  title: z.string().max(200).nullable().optional(),
  message: z.string().max(500).nullable().optional(),
});

export type FeatureFlagWrite = z.infer<typeof FlagPatch>;

async function assertAdmin(userId: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  type RoleRpc = (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
  const rpc = (supabaseAdmin as unknown as {rpc:RoleRpc}).rpc.bind(supabaseAdmin);
  const { data, error } = await rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error(`Role check failed: ${error.message}`);
  if (data !== true) throw new Error("Admin access required");
}

/** Set one flag, or several at once (the page's bulk enable/disable). */
export const setFeatureFlags = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ flags: z.array(FlagPatch).min(1).max(50) }).parse(input))
  .handler(async ({ data, context }) => {
    const userId = (context as { userId: string }).userId;
    await assertAdmin(userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rows = data.flags.map((flag) => ({
      key: flag.key,
      ...(flag.enabled === undefined ? {} : { enabled: flag.enabled }),
      ...(flag.status === undefined ? {} : { status: flag.status }),
      ...(flag.title === undefined ? {} : { title: flag.title }),
      ...(flag.message === undefined ? {} : { message: flag.message }),
      updated_by: userId,
    }));

    const { data: saved, error } = await supabaseAdmin
      .from("feature_flags")
      .upsert(rows as never)
      .select("*");
    if (error) throw new Error(`Feature flag write failed: ${error.message}`);

    // One audit row per call, never one per flag: the page's bulk action is one
    // decision by one person.
    const { error: auditError } = await supabaseAdmin.from("store_audit_log").insert({
      actor: userId,
      action: "admin.feature_flags_update",
      entity: "feature_flags",
      after: { keys: data.flags.map((f) => f.key), patch: data.flags },
    } as never);
    if (auditError) {
      // Audit must never block the change it records (codebase policy).
      console.warn("[feature-flags] audit write failed", auditError.message);
    }

    return { ok: true as const, flags: saved ?? [] };
  });

/** Staff truth read; do not use the browser's stale cached flag as an admin write precondition. */
export const getStoreEarlyAccessPromoStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const userId = (context as { userId: string }).userId;
    await assertAdmin(userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("feature_flags")
      .select("enabled, updated_at").eq("key", "store_early_access_promo").maybeSingle();
    if (error) throw new Error("Could not read the early-access marketing switch");
    return { enabled: data?.enabled === true, updatedAt: data?.updated_at ?? null };
  });
