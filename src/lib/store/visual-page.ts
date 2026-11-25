import { z } from "zod";
import { templateAssignmentsSchema } from "./visual-template-input";
import { safeThemeMedia } from "./homepage-theme";

export const pageSlug = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const pageKind = z.enum(["landing", "campaign", "faq", "policy", "template"]);
export const sectionKinds = [
  "entity_content",
  "hero_image",
  "hero_video",
  "slideshow",
  "featured_product",
  "product_grid",
  "collection_grid",
  "collection_carousel",
  "rich_text",
  "image_with_text",
  "video_with_text",
  "comparison",
  "benefits",
  "faq",
  "testimonials",
  "countdown",
  "offer_banner",
  "size_guide",
  "related_products",
  "articles",
  "trusted_info",
  "navigation",
  "announcement",
] as const;
export const blockKinds = [
  "group",
  "heading",
  "text",
  "image",
  "video",
  "button",
  "faq_item",
  "testimonial",
  "feature",
  "table_row",
] as const;
const sectionSet = new Set<string>(sectionKinds);
export const isSection = (kind: string) => sectionSet.has(kind);
const visibility = z.enum(["all", "mobile", "desktop", "hidden"]);
const boundedText = (max: number) => z.string().max(max).default("");
const media = z
  .string()
  .max(2048)
  .refine(
    (v) => v === "" || safeThemeMedia(v) !== null,
    "Use public artwork; no signed or private URLs.",
  )
  .default("");
export const pageHref = z
  .string()
  .max(400)
  .refine(
    (v) =>
      v === "" ||
      /^\/(?:store|privacy|terms|shipping-returns|guidelines|(?:product|pages|blog|collections)\/[a-z0-9]+(?:-[a-z0-9]+)*|blog)$/.test(
        v,
      ),
    "Use a canonical public page link.",
  );
const nodeSettings = z
  .object({
    heading: boundedText(160),
    text: boundedText(2400),
    image: media,
    mobileImage: media,
    video: media,
    poster: media,
    navigationPlacement: z.enum(["body", "header", "footer"]).default("body"),
    alt: boundedText(240),
    label: boundedText(80),
    href: pageHref.default(""),
    endsAt: z.string().datetime({ offset: true }).or(z.literal("")).default(""),
    align: z.enum(["left", "center", "right"]).default("left"),
    tone: z.enum(["default", "muted", "accent"]).default("default"),
    spacing: z.enum(["compact", "normal", "roomy"]).default("normal"),
    maxItems: z.number().int().min(1).max(12).default(4),
    productSlugs: z.array(pageSlug).max(12).default([]),
    articleSlugs: z.array(pageSlug).max(12).default([]),
    collectionSlugs: z.array(pageSlug).max(12).default([]),
    cells: z.array(z.string().max(160)).max(6).default([]),
  })
  .strict();
export const visualNodeSchema = z
  .object({
    id: z.string().uuid(),
    parentId: z.string().uuid().nullable(),
    kind: z.enum([...sectionKinds, ...blockKinds]),
    visible: visibility.default("all"),
    settings: nodeSettings,
  })
  .strict();
export type VisualNode = z.infer<typeof visualNodeSchema>;

export const visualDocumentSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: boundedText(300),
    ogImage: media,
    settings: z
      .object({
        font: z.enum(["brand", "sans", "serif"]).default("brand"),
        tone: z.enum(["dark", "light"]).default("dark"),
        spacing: z.enum(["compact", "normal", "roomy"]).default("normal"),
        button: z.enum(["rounded", "pill"]).default("rounded"),
      })
      .strict()
      .default({}),
    templateAssignments: templateAssignmentsSchema.optional(),
    nodes: z.array(visualNodeSchema).max(100).default([]),
  })
  .strict()
  .superRefine((d, ctx) => {
    const ids = new Map<string, VisualNode>();
    const fail = (message: string) => ctx.addIssue({ code: "custom", path: ["nodes"], message });
    for (const n of d.nodes) {
      if (ids.has(n.id)) fail("Duplicate node ID.");
      ids.set(n.id, n);
      if (isSection(n.kind) !== (n.parentId === null))
        fail("Sections must be at the root; blocks need a parent.");
      if ((n.settings.image || n.settings.mobileImage) && !n.settings.alt.trim())
        fail("Images require alternative text.");
      if (n.settings.video && !n.settings.heading.trim())
        fail("Videos require a descriptive heading.");
      if (n.settings.href && !n.settings.label.trim()) fail("Links require a readable label.");
      if (n.kind === "testimonial" && (!n.settings.text.trim() || !n.settings.heading.trim()))
        fail("Testimonials need supplied text and attribution.");
    }
    for (const n of d.nodes) {
      let parent = n.parentId,
        depth = 0;
      const seen = new Set([n.id]);
      while (parent !== null) {
        const p = ids.get(parent);
        if (!p || seen.has(parent)) {
          fail("Missing or cyclic parent.");
          break;
        }
        if (!isSection(p.kind) && p.kind !== "group")
          fail("Only sections and groups can contain blocks.");
        seen.add(parent);
        depth++;
        parent = p.parentId;
        if (depth > 3) {
          fail("Maximum nested block depth is three.");
          break;
        }
      }
    }
    if (d.nodes.filter((n) => n.parentId === null).length > 25) fail("Maximum 25 sections.");
    if (new TextEncoder().encode(JSON.stringify(d)).length > 180000)
      fail("Page document exceeds size limit.");
  });
export type VisualDocument = z.infer<typeof visualDocumentSchema>;
export const defaultDocument = (title: string): VisualDocument =>
  visualDocumentSchema.parse({ title });
export const newNode = (
  kind: VisualNode["kind"],
  parentId: string | null,
  id: string = crypto.randomUUID(),
): VisualNode => visualNodeSchema.parse({ id, parentId, kind, settings: {} });
export const childrenOf = (doc: VisualDocument, parentId: string | null) =>
  doc.nodes.filter((n) => n.parentId === parentId);
export function reorderNodes(doc: VisualDocument, parentId: string | null, ids: string[]) {
  const existing = childrenOf(doc, parentId).map((n) => n.id);
  if (
    ids.length !== existing.length ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) => existing.includes(id))
  )
    throw new Error("Reorder must contain exactly the siblings.");
  const ordered = ids.map((id) => doc.nodes.find((n) => n.id === id)!);
  let index = 0;
  return visualDocumentSchema.parse({
    ...doc,
    nodes: doc.nodes.map((n) => (n.parentId === parentId ? ordered[index++] : n)),
  });
}
export function descendants(doc: VisualDocument, id: string) {
  const result = new Set([id]);
  for (let i = 0; i < 4; i++)
    for (const n of doc.nodes) if (n.parentId && result.has(n.parentId)) result.add(n.id);
  return result;
}
export function removeNode(doc: VisualDocument, id: string) {
  if (!doc.nodes.some((n) => n.id === id)) throw new Error("Node not found.");
  const ids = descendants(doc, id);
  return visualDocumentSchema.parse({ ...doc, nodes: doc.nodes.filter((n) => !ids.has(n.id)) });
}
export function duplicateNode(doc: VisualDocument, id: string, makeId = () => crypto.randomUUID()) {
  if (!doc.nodes.some((n) => n.id === id)) throw new Error("Node not found.");
  const ids = descendants(doc, id);
  const replacements = new Map([...ids].map((old) => [old, makeId()]));
  const copies = doc.nodes
    .filter((n) => ids.has(n.id))
    .map((n) => ({
      ...n,
      id: replacements.get(n.id)!,
      parentId: n.parentId ? (replacements.get(n.parentId) ?? n.parentId) : null,
    }));
  return visualDocumentSchema.parse({ ...doc, nodes: [...doc.nodes, ...copies] });
}
export function moveNode(doc: VisualDocument, id: string, parentId: string | null) {
  if (!doc.nodes.some((n) => n.id === id)) throw new Error("Node not found.");
  return visualDocumentSchema.parse({
    ...doc,
    nodes: doc.nodes.map((n) => (n.id === id ? { ...n, parentId } : n)),
  });
}
export function validatePublishablePage(doc: VisualDocument) {
  const parsed = visualDocumentSchema.parse(doc);
  if (!parsed.nodes.some((n) => n.parentId === null && n.visible !== "hidden"))
    throw new Error("Add at least one visible section.");
  if (/^\s*\[qa\]/i.test(parsed.title)) throw new Error("Private QA pages cannot be published.");
  return parsed;
}
