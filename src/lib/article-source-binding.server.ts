import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const sourceBinding = z
  .object({
    product_id: z.string().uuid(),
    product_revision: z.string().regex(/^\d+$/),
    media_revision: z.string().regex(/^\d+$/),
    origin_event_id: z.string().uuid().nullable(),
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
    source_kind: z.enum(["catalog_backfill", "canonical_event"]),
  })
  .strict()
  .refine((v) => (v.origin_event_id === null) === (v.source_kind === "catalog_backfill"));
export type ArticleSourceBinding = z.infer<typeof sourceBinding>;
export async function readArticleSourceBinding(
  productId: string,
  db = supabaseAdmin,
): Promise<ArticleSourceBinding | null> {
  const { data, error } = await db.rpc(
    "omni_article_source_binding" as never,
    { p_product_id: productId } as never,
  );
  if (error) throw new Error("article_source_binding_unavailable");
  if (data === null) return null;
  const parsed = sourceBinding.safeParse(data);
  if (!parsed.success || parsed.data.product_id !== productId)
    throw new Error("invalid_article_source_binding");
  return parsed.data;
}
export function matchesArticleSourceBinding(value: unknown, expected: ArticleSourceBinding) {
  const parsed = sourceBinding.safeParse(value);
  return (
    parsed.success &&
    (Object.keys(expected) as Array<keyof ArticleSourceBinding>).every(
      (k) => expected[k] === parsed.data[k],
    )
  );
}
