import { z } from "zod";

export const WEBMCP_KIT_LIMIT = 50;
export const WEBMCP_LABEL_LIMIT = 450;
export const WEBMCP_LABEL_NODE_LIMIT = 256;
export const WEBMCP_SLUG_LIMIT = 200;
// Require the actual string end; `$` alone also accepts a final line break in JavaScript.
export const WEBMCP_KIT_CODE_PATTERN = "^[a-z0-9-]{1,64}(?![\\s\\S])";
const KitCode = z.string().regex(new RegExp(WEBMCP_KIT_CODE_PATTERN));
const slugPattern = "^[a-z0-9-]+(?![\\s\\S])";
const ProductSlug = z.string().min(1).max(WEBMCP_SLUG_LIMIT).regex(new RegExp(slugPattern));

export const ListVisibleKitsInput = z.object({}).strict();
export const SelectVisibleKitInput = z.object({ kit_code: KitCode }).strict();

const beforeActionCodes = [
  "invalid_input",
  "page_unavailable",
  "ambiguous_page",
  "page_too_large",
  "kit_unavailable",
  "execution_cancelled",
] as const;
export type WebMcpBeforeActionCode = (typeof beforeActionCodes)[number];
const messages: Record<WebMcpBeforeActionCode, string> = {
  invalid_input: "Use the exact arguments described by this tool.",
  page_unavailable: "The public product page is not ready. Use its visible controls.",
  ambiguous_page: "Kit controls are ambiguous on this page. Use the page controls.",
  page_too_large:
    "This page has more kit content than this tool can safely read. Use the page controls.",
  kit_unavailable: "The requested kit is not visible and available on this product page.",
  execution_cancelled: "The page action was cancelled before a selection was requested.",
};

const BeforeActionFailure = z
  .object({
    ok: z.literal(false),
    error: z
      .object({
        code: z.enum(beforeActionCodes),
        message: z.string().min(1).max(180),
        outcome: z.literal("not_applied"),
      })
      .strict(),
  })
  .strict();
const UnverifiedSelection = z
  .object({
    ok: z.literal(false),
    error: z
      .object({
        code: z.literal("selection_unverified"),
        message: z.string().min(1).max(180),
        outcome: z.literal("unverified"),
      })
      .strict(),
  })
  .strict();

export type WebMcpBeforeActionFailure = z.infer<typeof BeforeActionFailure>;
export function webMcpFailure(code: WebMcpBeforeActionCode): WebMcpBeforeActionFailure {
  return { ok: false, error: { code, message: messages[code], outcome: "not_applied" } };
}
export function unverifiedKitSelection(): z.infer<typeof UnverifiedSelection> {
  return {
    ok: false,
    error: {
      code: "selection_unverified",
      outcome: "unverified",
      message: "The page action could not be verified. Inspect the page before trying again.",
    },
  };
}

const KitView = z
  .object({
    kit_code: KitCode,
    selected: z.boolean(),
    visible_label: z.string().max(WEBMCP_LABEL_LIMIT),
    label_truncated: z.boolean(),
  })
  .strict();
export type VisibleKitView = z.infer<typeof KitView>;
const ListSuccess = z
  .object({
    ok: z.literal(true),
    product_slug: ProductSlug,
    kits: z.array(KitView).max(WEBMCP_KIT_LIMIT),
    returned: z.number().int().min(0).max(WEBMCP_KIT_LIMIT),
    candidate_limit: z.literal(WEBMCP_KIT_LIMIT),
    source: z.literal("visible product page"),
    read_scope: z.literal("visible_interactable_kit_buttons"),
    read_only: z.literal(true),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.returned !== value.kits.length)
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Incorrect returned count" });
    if (new Set(value.kits.map((kit) => kit.kit_code)).size !== value.kits.length) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Ambiguous kit codes" });
    }
  });
const SelectSuccess = z
  .object({
    ok: z.literal(true),
    product_slug: ProductSlug,
    selected_kit_requested: KitCode,
    action: z.literal("reversible_page_selection"),
    selection_status: z.literal("requested"),
    checkout_started: z.literal(false),
    payment_attempted: z.literal(false),
    note: z.literal("Review size and personalization before checkout; no purchase was made."),
  })
  .strict();
export const ListVisibleKitsOutput = z.union([ListSuccess, BeforeActionFailure]);
export const SelectVisibleKitOutput = z.union([
  SelectSuccess,
  BeforeActionFailure,
  UnverifiedSelection,
]);
export type ListVisibleKitsResult = z.infer<typeof ListVisibleKitsOutput>;
export type SelectVisibleKitResult = z.infer<typeof SelectVisibleKitOutput>;

const objectSchema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const kitCodeSchema = {
  type: "string",
  minLength: 1,
  maxLength: 64,
  pattern: WEBMCP_KIT_CODE_PATTERN,
};
const slugSchema = {
  type: "string",
  minLength: 1,
  maxLength: WEBMCP_SLUG_LIMIT,
  pattern: slugPattern,
};
const failureSchema = objectSchema({
  ok: { const: false },
  error: objectSchema({
    code: { type: "string", enum: [...beforeActionCodes] },
    message: { type: "string", minLength: 1, maxLength: 180 },
    outcome: { const: "not_applied" },
  }),
});

// Explicit schemas are the browser-facing contract. Runtime Zod validators above
// enforce inputs; independent AJV tests check every returned result against these.
export const listVisibleKitsInputSchema = objectSchema({});
export const selectVisibleKitInputSchema = objectSchema({
  kit_code: {
    ...kitCodeSchema,
    description: "Exact kit code from ilwir_store_list_visible_kits.",
  },
});
export const listVisibleKitsOutputSchema = {
  type: "object",
  oneOf: [
    objectSchema({
      ok: { const: true },
      product_slug: slugSchema,
      kits: {
        type: "array",
        maxItems: WEBMCP_KIT_LIMIT,
        items: objectSchema({
          kit_code: kitCodeSchema,
          selected: { type: "boolean" },
          visible_label: { type: "string", maxLength: WEBMCP_LABEL_LIMIT },
          label_truncated: { type: "boolean" },
        }),
      },
      returned: { type: "integer", minimum: 0, maximum: WEBMCP_KIT_LIMIT },
      candidate_limit: { const: WEBMCP_KIT_LIMIT },
      source: { const: "visible product page" },
      read_scope: { const: "visible_interactable_kit_buttons" },
      read_only: { const: true },
    }),
    failureSchema,
  ],
};
export const selectVisibleKitOutputSchema = {
  type: "object",
  oneOf: [
    objectSchema({
      ok: { const: true },
      product_slug: slugSchema,
      selected_kit_requested: kitCodeSchema,
      action: { const: "reversible_page_selection" },
      selection_status: { const: "requested" },
      checkout_started: { const: false },
      payment_attempted: { const: false },
      note: { const: "Review size and personalization before checkout; no purchase was made." },
    }),
    failureSchema,
    objectSchema({
      ok: { const: false },
      error: objectSchema({
        code: { const: "selection_unverified" },
        outcome: { const: "unverified" },
        message: { type: "string", minLength: 1, maxLength: 180 },
      }),
    }),
  ],
};
