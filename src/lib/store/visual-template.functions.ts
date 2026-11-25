import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pageListSchema } from "./visual-page-input";
import { pageSlug, visualDocumentSchema } from "./visual-page";
import { templateEntitySchema } from "./visual-template-input";
export const readReleasedEntityTemplateFn = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => templateEntitySchema.parse(data))
  .handler(async ({ data }) =>
    (await import("./visual-template.server")).readReleasedEntityTemplate(data),
  );
export const resolveTemplateEntityFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => templateEntitySchema.parse(data))
  .handler(async ({ context, data }) =>
    (await import("./visual-template.server")).resolveTemplateEntity(context.userId, data),
  );
export const listVisualTemplatesFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => pageListSchema.parse(data))
  .handler(async ({ context, data }) =>
    (await import("./visual-template.server")).listVisualTemplates(context.userId, data),
  );
export const getVisualTemplateFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({ id: z.string().uuid(), revision: z.number().int().positive().max(2147483647) })
      .strict()
      .parse(data),
  )
  .handler(async ({ context, data }) =>
    (await import("./visual-template.server")).getVisualTemplate(
      context.userId,
      data.id,
      data.revision,
    ),
  );
export const previewEntityTemplateFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        entity: templateEntitySchema,
        entityId: z.string().uuid().nullable().optional(),
        document: visualDocumentSchema,
      })
      .strict()
      .parse(data),
  )
  .handler(async ({ context, data }) =>
    (await import("./visual-template.server")).previewEntityTemplate(context.userId, data),
  );

/** Public kind resolution avoids guessing digital vs physical from a stale client record. */
export const readReleasedProductTemplateFn = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => z.object({ slug: pageSlug }).strict().parse(data))
  .handler(async ({ data }) =>
    (await import("./visual-template.server")).readReleasedProductTemplate(data.slug),
  );
