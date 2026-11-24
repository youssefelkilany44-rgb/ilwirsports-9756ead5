import { z } from "zod";

export const TEMPLATE_ASSIGNMENTS_SLUG = "ilwir-template-assignments";
export const templateEntityKinds = [
  "product",
  "digital_product",
  "collection",
  "article",
  "landing",
  "public_page",
] as const;
export const publicTemplatePages = ["privacy", "terms", "shipping-returns", "guidelines"] as const;
export const isVisualConfigurationSlug = (slug: string) =>
  slug === TEMPLATE_ASSIGNMENTS_SLUG || slug === "ilwir-store-navigation";
const slug = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const templateEntitySchema = z
  .object({
    kind: z.enum(templateEntityKinds),
    slug,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      /^qa(-|$)/.test(value.slug) ||
      isVisualConfigurationSlug(value.slug) ||
      (value.kind === "public_page" &&
        !(publicTemplatePages as readonly string[]).includes(value.slug))
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Choose an eligible public entity. Homepage and app chrome are not template targets.",
      });
  });
export const templateAssignmentSchema = z
  .object({
    kind: z.enum(templateEntityKinds),
    slug,
    entityId: z.string().uuid().nullable(),
    templateId: z.string().uuid(),
    templateRevision: z.number().int().positive().max(2147483647),
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.kind === "public_page") !== (value.entityId === null))
      ctx.addIssue({
        code: "custom",
        message: "Entity assignments require the exact current entity identity.",
      });
    const parsed = templateEntitySchema.safeParse({ kind: value.kind, slug: value.slug });
    if (!parsed.success)
      ctx.addIssue({
        code: "custom",
        message: parsed.error.issues[0]?.message ?? "Invalid entity.",
      });
  });
export const templateAssignmentsSchema = z
  .array(templateAssignmentSchema)
  .max(100)
  .superRefine((rows, ctx) => {
    const keys = new Set<string>();
    for (const row of rows) {
      const key = row.kind + ":" + row.slug;
      if (keys.has(key))
        ctx.addIssue({
          code: "custom",
          message: "An entity can have only one template assignment.",
        });
      keys.add(key);
    }
  });
export type TemplateEntity = z.infer<typeof templateEntitySchema>;
export type TemplateAssignment = z.infer<typeof templateAssignmentSchema>;
