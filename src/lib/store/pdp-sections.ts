/**
 * Spec037 Agent4: bounded, versioned PDP section layout. Stored in the
 * existing product.metadata JSONB by the authoritative product mutation RPC.
 * Media references are IDs of already attached, owner-reviewed assets; no
 * caller-supplied embed HTML, external media URL or script is accepted.
 */
import { z } from "zod";

const FAQ = z.object({
  question: z.string().trim().min(3).max(180),
  answer: z.string().trim().min(3).max(900),
}).strict();

export const PdpSectionSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(["text", "highlights", "image", "video", "faq"]),
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().max(2400).optional(),
  items: z.array(z.string().trim().min(2).max(220)).min(1).max(8).optional(),
  image_id: z.string().uuid().optional(),
  faqs: z.array(FAQ).min(1).max(8).optional(),
  hidden: z.boolean().default(false),
}).strict().superRefine((value, ctx) => {
  if (value.kind === "text" && !value.body?.trim())
    ctx.addIssue({ code: "custom", message: "Text section needs body", path: ["body"] });
  if (value.kind === "highlights" && !value.items?.length)
    ctx.addIssue({ code: "custom", message: "Highlights need at least one item", path: ["items"] });
  if (value.kind === "image" && !value.image_id)
    ctx.addIssue({ code: "custom", message: "Image must refer to a product image ID", path: ["image_id"] });
  if (value.kind === "faq" && !value.faqs?.length)
    ctx.addIssue({ code: "custom", message: "FAQ section needs authored answers", path: ["faqs"] });
  if (value.kind !== "image" && value.image_id)
    ctx.addIssue({ code: "custom", message: "Unexpected image reference", path: ["image_id"] });
  if (value.kind !== "highlights" && value.items)
    ctx.addIssue({ code: "custom", message: "Unexpected highlights payload", path: ["items"] });
  if (value.kind !== "faq" && value.faqs)
    ctx.addIssue({ code: "custom", message: "Unexpected FAQ payload", path: ["faqs"] });
});
export const PdpSectionsSchema = z.array(PdpSectionSchema).max(12).superRefine((sections, ctx) => {
  const ids = sections.map((s) => s.id);
  if (new Set(ids).size !== ids.length)
    ctx.addIssue({ code: "custom", message: "Section IDs must be unique" });
});
export type PdpSection = z.infer<typeof PdpSectionSchema>;
export const PDP_SECTIONS_METADATA_KEY = "pdp_sections_v1" as const;

/** A malformed saved layout never bricks the public product page. */
export function readPdpSections(metadata: unknown): PdpSection[] {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return [];
  const result = PdpSectionsSchema.safeParse(
    (metadata as Record<string, unknown>)[PDP_SECTIONS_METADATA_KEY],
  );
  return result.success ? result.data : [];
}

/** Preserve SEO/pricing/other metadata, never replace the whole object blindly. */
export function mergePdpSectionsMetadata(metadata: unknown, sections: PdpSection[]) {
  const original = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? metadata as Record<string, unknown> : {};
  return { ...original, [PDP_SECTIONS_METADATA_KEY]: PdpSectionsSchema.parse(sections) };
}

/** Validate references against the target product's existing managed media. */
export function validatePdpSectionMedia(
  sections: PdpSection[],
  imageIds: readonly string[],
  videoUrl: string | null,
): { ok: true } | { ok: false; reason: string } {
  const allowed = new Set(imageIds);
  for (const section of sections) {
    if (section.kind === "image" && (!section.image_id || !allowed.has(section.image_id)))
      return { ok: false, reason: "image_not_attached_to_product" };
    if (section.kind === "video" && !videoUrl)
      return { ok: false, reason: "product_video_unavailable" };
  }
  return { ok: true };
}
