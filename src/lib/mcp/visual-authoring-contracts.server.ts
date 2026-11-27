import { z } from "zod";
import {
  blockKinds,
  sectionKinds,
  visualDocumentSchema,
  visualNodeSchema,
} from "@/lib/store/visual-page";

// Operational metadata-payload bound; the MCP envelope also carries text.
export const VISUAL_AUTHORING_OUTPUT_BYTES = 262144;
const ORDERING = "Sibling order is document array order.";

export const visualAuthoringSchema = z
  .object({
    sectionKinds: z.array(z.enum(sectionKinds)).length(sectionKinds.length),
    blockKinds: z.array(z.enum(blockKinds)).length(blockKinds.length),
    defaultNode: visualNodeSchema,
    documentExample: visualDocumentSchema,
    limits: z
      .object({ sections: z.literal(25), nodes: z.literal(100), nestedDepth: z.literal(3) })
      .strict(),
    ordering: z.literal(ORDERING),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.sectionKinds.every((kind, index) => kind === sectionKinds[index])) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sectionKinds"],
        message: "Section kinds must match the canonical authoring configuration.",
      });
    }
    if (!value.blockKinds.every((kind, index) => kind === blockKinds[index])) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["blockKinds"],
        message: "Block kinds must match the canonical authoring configuration.",
      });
    }
    if (
      new TextEncoder().encode(JSON.stringify(value)).byteLength > VISUAL_AUTHORING_OUTPUT_BYTES
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Visual authoring metadata exceeds the output byte limit.",
      });
    }
  })
  .describe("Canonical visual authoring metadata, at most 256 KiB of UTF-8 JSON payload.");

export type VisualAuthoringMetadata = z.infer<typeof visualAuthoringSchema>;

/** Only fixed local metadata. The caller must complete the existing admin guard. */
export function buildVisualAuthoringMetadata(): VisualAuthoringMetadata {
  return visualAuthoringSchema.parse({
    sectionKinds,
    blockKinds,
    defaultNode: visualNodeSchema.parse({
      id: "00000000-0000-4000-8000-000000000001",
      parentId: null,
      kind: "rich_text",
      settings: {},
    }),
    documentExample: visualDocumentSchema.parse({ title: "Example" }),
    limits: { sections: 25, nodes: 100, nestedDepth: 3 },
    ordering: ORDERING,
  });
}
