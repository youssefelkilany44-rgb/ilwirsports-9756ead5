import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { freeProductJourneyPolicySchema } from "@/lib/free-product-journey-contract";

type AdminContext = {
  userId: string;
  supabase: {
    rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
  };
};
async function assertAdmin(context: AdminContext) {
  if (!context.userId) throw new Error("Forbidden");
  for (const role of ADMIN_AUTHORITY_ROLES) {
    const result = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: role,
    });
    if (result.error) throw new Error("Role check failed.");
    if (result.data === true) return;
  }
  throw new Error("Forbidden");
}

export const freeJourneyAdminPolicySchema = z
  .object({
    source_product_id: z.string().uuid(),
    enabled: z.boolean(),
    revision: z.string().uuid(),
    channel: z.enum(["email", "push"]),
    locale: z.literal("en"),
    stages: freeProductJourneyPolicySchema.shape.stages,
    configured_by: z.string().uuid(),
    configured_at: z.string().datetime({ offset: true }),
    activated_at: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export type FreeJourneyAdminPolicy = z.infer<typeof freeJourneyAdminPolicySchema>;

const SOURCE_PAGE_SIZE = 50;
const sourceRows = z
  .array(z.object({ source_product_id: z.string().uuid() }).strict())
  .max(SOURCE_PAGE_SIZE);
const productRows = z
  .array(z.object({ id: z.string().uuid(), title: z.string().trim().min(1) }).strict())
  .max(SOURCE_PAGE_SIZE);

/** Read the existing reward-policy source authority; no entitlement, grant,
 * reward, consent or campaign is created by this selector. */
export const listFreeProductJourneySources = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ page: z.number().int().min(0).max(100_000).default(0) })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context as unknown as AdminContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const offset = data.page * SOURCE_PAGE_SIZE;
    const result = await supabaseAdmin
      .from("commerce_free_reward_policies" as never)
      .select("source_product_id", { count: "exact" })
      .order("source_product_id", { ascending: true })
      .range(offset, offset + SOURCE_PAGE_SIZE - 1);
    const parsed = sourceRows.safeParse(result.data);
    if (
      result.error ||
      !parsed.success ||
      typeof result.count !== "number" ||
      !Number.isSafeInteger(result.count) ||
      result.count < 0
    )
      throw new Error("Free-product sources could not be loaded.");
    if (parsed.data.length !== Math.min(SOURCE_PAGE_SIZE, Math.max(0, result.count - offset)))
      throw new Error("Free-product source coverage could not be verified.");
    const ids = parsed.data.map((row) => row.source_product_id);
    if (new Set(ids).size !== ids.length)
      throw new Error("Free-product sources could not be verified.");
    let products: z.infer<typeof productRows> = [];
    if (ids.length > 0) {
      const result = await supabaseAdmin
        .from("products")
        .select("id,title", { count: "exact" })
        .in("id", ids);
      const parsed = productRows.safeParse(result.data);
      if (
        result.error ||
        !parsed.success ||
        result.count !== ids.length ||
        parsed.data.length !== ids.length ||
        new Set(parsed.data.map((product) => product.id)).size !== ids.length
      )
        throw new Error("Free-product names could not be loaded.");
      products = parsed.data;
    }
    const names = new Map(products.map((product) => [product.id, product.title]));
    if (names.size !== ids.length || ids.some((id) => !names.has(id)))
      throw new Error("Free-product names could not be verified.");
    return {
      sources: ids.map((id) => ({ id, title: names.get(id)! })),
      page: data.page,
      total: result.count,
      has_more: offset + ids.length < result.count,
    };
  });

/** A current revision read supports safe CAS editing and reconciliation of an
 * uncertain save. This endpoint has no activation capability. */
export const getFreeProductJourneyPolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ source_product_id: z.string().uuid() }).strict().parse(input),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context as unknown as AdminContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin
      .from("omni_free_journey_policies" as never)
      .select(
        "source_product_id,enabled,revision,channel,locale,stages,configured_by,configured_at,activated_at",
      )
      .eq("source_product_id", data.source_product_id)
      .maybeSingle();
    if (result.error) throw new Error("The current journey policy could not be loaded.");
    if (result.data === null) return { state: "not_configured" as const, policy: null };
    const policy = freeJourneyAdminPolicySchema.safeParse(result.data);
    if (!policy.success || policy.data.source_product_id !== data.source_product_id)
      throw new Error("The current journey policy could not be verified.");
    return { state: "configured" as const, policy: policy.data };
  });
