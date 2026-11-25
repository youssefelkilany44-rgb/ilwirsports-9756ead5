import { z } from "zod";
import { visualDocumentSchema } from "./visual-page";
import { templateEntitySchema, type TemplateEntity } from "./visual-template-input";

export const visualTemplatePreviewRequestSchema = z
  .object({
    templateId: z.string().uuid(),
    revision: z.number().int().positive().max(2147483647),
    channel: z.string().uuid(),
  })
  .strict();
export type VisualTemplatePreviewRequest = z.infer<typeof visualTemplatePreviewRequestSchema>;
const queryNames = [
  "ilwir_template_preview",
  "ilwir_template_revision",
  "ilwir_template_channel",
] as const;

/** A public URL carries only identities; private drafts never enter URLs or query caches. */
export function parseVisualTemplatePreview(search: string): VisualTemplatePreviewRequest | null {
  const params = new URLSearchParams(search);
  if (queryNames.some((key) => params.getAll(key).length !== 1)) return null;
  const revision = params.get(queryNames[1])!;
  if (!/^[1-9][0-9]{0,9}$/.test(revision)) return null;
  const parsed = visualTemplatePreviewRequestSchema.safeParse({
    templateId: params.get(queryNames[0]),
    revision: Number(revision),
    channel: params.get(queryNames[2]),
  });
  return parsed.success ? parsed.data : null;
}
export function visualTemplateEntityPath(input: TemplateEntity): string {
  const entity = templateEntitySchema.parse(input);
  const prefix = {
    product: "/product/",
    digital_product: "/product/",
    collection: "/collections/",
    article: "/blog/",
    landing: "/pages/",
    public_page: "/",
  } as const;
  return prefix[entity.kind] + entity.slug;
}
export function buildVisualTemplatePreviewUrl(
  entity: TemplateEntity,
  input: VisualTemplatePreviewRequest,
  origin: string,
): string {
  const request = visualTemplatePreviewRequestSchema.parse(input);
  const base = new URL(origin);
  if (!["https:", "http:"].includes(base.protocol) || base.origin !== origin)
    throw new Error("Choose this site's public preview route.");
  const url = new URL(visualTemplateEntityPath(entity), base);
  url.searchParams.set(queryNames[0], request.templateId);
  url.searchParams.set(queryNames[1], String(request.revision));
  url.searchParams.set(queryNames[2], request.channel);
  return url.href;
}

const envelope = {
  type: z.literal("ilwir-template-preview-v1"),
  ...visualTemplatePreviewRequestSchema.shape,
  entity: templateEntitySchema,
  actorId: z.string().uuid(),
  // New for each child lifecycle/actor epoch; tab-local actor counters are not comparable.
  session: z.string().uuid(),
};
const sequence = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const visualTemplatePreviewMessageSchema = z.discriminatedUnion("event", [
  z.object({ ...envelope, event: z.literal("ready") }).strict(),
  z
    .object({ ...envelope, event: z.literal("draft"), sequence, document: visualDocumentSchema })
    .strict(),
  z.object({ ...envelope, event: z.literal("pending"), sequence }).strict(),
  z.object({ ...envelope, event: z.literal("unavailable"), sequence }).strict(),
  z.object({ ...envelope, event: z.literal("ended"), sequence }).strict(),
]);
export type VisualTemplatePreviewMessage = z.infer<typeof visualTemplatePreviewMessageSchema>;
export function matchesVisualTemplatePreview(
  message: VisualTemplatePreviewMessage,
  request: VisualTemplatePreviewRequest,
  entity: TemplateEntity,
  actorId: string,
): boolean {
  return (
    message.templateId === request.templateId &&
    message.revision === request.revision &&
    message.channel === request.channel &&
    message.entity.kind === entity.kind &&
    message.entity.slug === entity.slug &&
    message.actorId === actorId
  );
}
