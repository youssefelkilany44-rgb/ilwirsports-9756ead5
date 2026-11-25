import { withDeadline } from "@/lib/ssr-deadline";
import {
  readReleasedEntityTemplateFn,
  readReleasedProductTemplateFn,
} from "./visual-template.functions";
import { templateEntitySchema, type TemplateEntity } from "./visual-template-input";

export type LoadedEntityTemplate =
  | (NonNullable<Awaited<ReturnType<typeof readReleasedEntityTemplateFn>>> & {
      entity: TemplateEntity;
    })
  | null;

/** Optional presentation must not turn a healthy native page into a slow/error page. */
async function bounded(read: () => Promise<LoadedEntityTemplate>): Promise<LoadedEntityTemplate> {
  try {
    return await withDeadline(
      read(),
      typeof window === "undefined" ? 1_500 : 400,
      null,
      "released-entity-template",
    );
  } catch {
    return null;
  }
}
export function loadEntityTemplate(entity: TemplateEntity): Promise<LoadedEntityTemplate> {
  if (!templateEntitySchema.safeParse(entity).success) return Promise.resolve(null);
  return bounded(async () => {
    const result = await readReleasedEntityTemplateFn({ data: entity });
    return result ? { ...result, entity } : null;
  });
}
/** Resolve the current public product kind server-side, parallel to route SEO. */
export function loadProductTemplate(slug: string): Promise<LoadedEntityTemplate> {
  return bounded(() => readReleasedProductTemplateFn({ data: { slug } }));
}
