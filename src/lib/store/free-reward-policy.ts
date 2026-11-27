import { z } from "zod";

const uuid = z.string().uuid();
const canonicalUuid = uuid.refine(
  (value) => value === value.toLowerCase(),
  "Use the canonical lowercase UUID from the scope resolver.",
);
const currency = z.string().regex(/^[A-Z]{3}$/);
const status = z.enum(["draft", "scheduled", "published", "archived"]);
export const FREE_REWARD_TARGET_LIMIT = 50;
export const freeRewardUnitCostSchema = z.number().int().min(0).max(999999999);

function strictlyOrdered(ids: string[]) {
  return ids.every((id, index) => index === 0 || ids[index - 1] < id);
}

// Only selector requests are normalized. A signed policy/snapshot is never
// silently sorted, lowercased, or supplied with a new scope:null field.
const selectorIds = z
  .array(uuid)
  .max(FREE_REWARD_TARGET_LIMIT)
  .refine(
    (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
    "Select each ID only once.",
  )
  .transform((ids) => ids.map((id) => id.toLowerCase()).sort());
const snapshotIds = z
  .array(canonicalUuid)
  .max(FREE_REWARD_TARGET_LIMIT)
  .refine(strictlyOrdered, "Scope IDs must be unique and in resolver order.");

export const freeRewardScopeSelectorsSchema = z
  .object({
    version: z.literal(1),
    product_ids: selectorIds,
    collection_ids: selectorIds,
  })
  .strict()
  .refine(
    (scope) => scope.product_ids.length + scope.collection_ids.length > 0,
    "Choose at least one product or collection.",
  );

export const freeRewardResolvedIdentitySchema = z
  .object({
    variant_id: canonicalUuid,
    product_id: canonicalUuid,
    collection_id: canonicalUuid.nullable(),
  })
  .strict();

export const freeRewardScopeSnapshotSchema = z
  .object({
    version: z.literal(1),
    product_ids: snapshotIds,
    collection_ids: snapshotIds,
    catalog_revision: z.string().regex(/^[a-f0-9]{64}$/),
    resolved_targets: z.array(freeRewardResolvedIdentitySchema).max(FREE_REWARD_TARGET_LIMIT),
  })
  .strict()
  .superRefine((scope, ctx) => {
    if (scope.product_ids.length + scope.collection_ids.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose at least one product or collection.",
        path: ["product_ids"],
      });
    }
    if (!strictlyOrdered(scope.resolved_targets.map((target) => target.variant_id))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Resolved variants must be unique and in resolver order.",
        path: ["resolved_targets"],
      });
    }
    scope.resolved_targets.forEach((target, index) => {
      if (
        !scope.product_ids.includes(target.product_id) &&
        !(target.collection_id && scope.collection_ids.includes(target.collection_id))
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "A resolved variant must belong to the selected product or original collection.",
          path: ["resolved_targets", index],
        });
      }
    });
  });

export const freeRewardScopeResolvedTargetSchema = freeRewardResolvedIdentitySchema
  .extend({
    product_title: z.string(),
    product_status: status,
    is_active: z.boolean(),
    catalog_visible: z.boolean(),
    variant_size: z.string().nullable(),
    variant_color: z.string().nullable(),
    unit_price_cents: z.number().int().positive(),
    currency,
    // Selling price is display information. The resolver cannot approve a cost.
    unit_cost_cents: z.null(),
  })
  .strict();
export const freeRewardScopeCollectionSchema = z
  .object({
    id: canonicalUuid,
    title: z.string(),
    slug: z.string(),
    status,
    draft_of: canonicalUuid.nullable(),
  })
  .strict();

export const freeRewardScopeResolutionSchema = z
  .object({
    scope: freeRewardScopeSnapshotSchema,
    targets: z.array(freeRewardScopeResolvedTargetSchema).max(FREE_REWARD_TARGET_LIMIT),
    collections: z.array(freeRewardScopeCollectionSchema).max(FREE_REWARD_TARGET_LIMIT),
    target_count: z.number().int().min(0).max(FREE_REWARD_TARGET_LIMIT),
    target_limit: z.literal(50),
  })
  .strict()
  .superRefine((result, ctx) => {
    const identities = result.scope.resolved_targets;
    if (
      result.target_count !== result.targets.length ||
      result.target_count !== identities.length
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "The scope resolver returned an incomplete target count.",
        path: ["target_count"],
      });
    }
    result.targets.forEach((target, index) => {
      const identity = identities[index];
      if (
        !identity ||
        identity.variant_id !== target.variant_id ||
        identity.product_id !== target.product_id ||
        identity.collection_id !== target.collection_id
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Display targets must match the complete resolved identity set.",
          path: ["targets", index],
        });
      }
    });
    if (
      result.collections.length !== result.scope.collection_ids.length ||
      result.collections.some(
        (collection, index) => collection.id !== result.scope.collection_ids[index],
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selected collection details must be complete and in resolver order.",
        path: ["collections"],
      });
    }
  });

const approvedTarget = z
  .object({ variant_id: uuid, unit_cost_cents: freeRewardUnitCostSchema })
  .strict();
const policyFields = {
  enabled: z.boolean(),
  percent: z.union([z.literal(5), z.literal(10)]),
  expiry_days: z.number().int().min(1).max(90),
  currency,
  min_margin_bps: z.number().int().min(0).max(10000),
  targets: z.array(approvedTarget).max(FREE_REWARD_TARGET_LIMIT),
  // Preserve approved evidence bytes, including historical surrounding spaces.
  // Trimming here would change exact-disable and signed replay payloads.
  cost_evidence: z.string().max(250),
  scope: freeRewardScopeSnapshotSchema.nullable().optional(),
};

function validateScopedCosts(
  policy: {
    targets: Array<{ variant_id: string; unit_cost_cents: number }>;
    scope?: z.infer<typeof freeRewardScopeSnapshotSchema> | null;
  },
  ctx: z.RefinementCtx,
) {
  if (!policy.scope) return;
  const identities = policy.scope.resolved_targets;
  if (
    policy.targets.length !== identities.length ||
    policy.targets.some((target, index) => target.variant_id !== identities[index]?.variant_id)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "Approve one numeric cost for every resolved variant, in resolver order; no subset or extra target is allowed.",
      path: ["targets"],
    });
  }
}

export const freeRewardPolicySchema = z
  .object(policyFields)
  .strict()
  .superRefine(validateScopedCosts);
// Old audit JSON omitted scope. Normalize reads only, so old receipts and a new
// select(*) row with scope:null compare equally without inventing provenance.
export const freeRewardRecordSchema = z
  .object({
    ...policyFields,
    scope: freeRewardScopeSnapshotSchema.nullable().default(null),
    source_product_id: uuid,
    revision: uuid,
    updated_by: uuid,
    updated_at: z.string(),
  })
  .strict()
  .superRefine(validateScopedCosts);

// Incomplete local drafts have their own schema. Null never crosses the write boundary.
export const freeRewardPolicyDraftSchema = z
  .object({
    ...policyFields,
    targets: z
      .array(
        z
          .object({ variant_id: z.string(), unit_cost_cents: freeRewardUnitCostSchema.nullable() })
          .strict(),
      )
      .max(FREE_REWARD_TARGET_LIMIT),
  })
  .strict();
export const freeRewardScopeDraftRowSchema = freeRewardResolvedIdentitySchema
  .extend({
    unit_cost_cents: freeRewardUnitCostSchema.nullable(),
  })
  .strict();

export const freeRewardReadSchema = z.object({ source_product_id: uuid }).strict();
export const freeRewardScopeResolveSchema = freeRewardReadSchema
  .extend({ currency, scope: freeRewardScopeSelectorsSchema })
  .strict();
export const freeRewardCommandSchema = freeRewardReadSchema
  .extend({
    policy: freeRewardPolicySchema,
    expected_revision: uuid.nullable().optional(),
    confirm_token: z.string().min(1).max(512).optional(),
    approval: z.literal("APPROVE REWARD COSTS").optional(),
  })
  .strict();
export const freeRewardPolicyResultSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("preview"),
    current: freeRewardRecordSchema.nullable(),
    proposed: freeRewardPolicySchema,
    expected_revision: uuid.nullable(),
    confirm_token: z.string(),
    warning: z.string(),
  }),
  z.object({
    state: z.literal("confirmed"),
    audit_id: uuid,
    policy: freeRewardRecordSchema,
    replayed: z.boolean(),
    read_back: z.enum(["verified", "superseded", "unavailable"]),
  }),
]);

export type FreeRewardPolicy = z.infer<typeof freeRewardPolicySchema>;
export type FreeRewardPolicyDraft = z.infer<typeof freeRewardPolicyDraftSchema>;
export type FreeRewardPolicyRecord = z.infer<typeof freeRewardRecordSchema>;
export type FreeRewardPolicyResult = z.infer<typeof freeRewardPolicyResultSchema>;
export type FreeRewardScopeSelectors = z.infer<typeof freeRewardScopeSelectorsSchema>;
export type FreeRewardScopeSnapshot = z.infer<typeof freeRewardScopeSnapshotSchema>;
export type FreeRewardScopeResolution = z.infer<typeof freeRewardScopeResolutionSchema>;

export function freeRewardPolicyFromRecord(record: FreeRewardPolicyRecord): FreeRewardPolicy {
  return freeRewardPolicySchema.parse({
    enabled: record.enabled,
    percent: record.percent,
    expiry_days: record.expiry_days,
    currency: record.currency,
    min_margin_bps: record.min_margin_bps,
    targets: record.targets,
    cost_evidence: record.cost_evidence,
    ...(record.scope ? { scope: record.scope } : {}),
  });
}

export function freeRewardPolicyBlockers(policy: FreeRewardPolicy): string[] {
  const out: string[] = [];
  if (
    new Set(policy.targets.map((target) => target.variant_id.toLowerCase())).size !==
    policy.targets.length
  )
    out.push("Target variants must be unique.");
  if (
    policy.enabled &&
    (!policy.targets.length || policy.min_margin_bps <= 0 || policy.cost_evidence.trim().length < 8)
  ) {
    out.push(
      "Enabling requires approved costs, target variants and a positive retained margin floor.",
    );
  }
  return out;
}
