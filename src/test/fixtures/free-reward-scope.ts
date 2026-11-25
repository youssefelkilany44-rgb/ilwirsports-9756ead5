import type {
  FreeRewardPolicy,
  FreeRewardPolicyRecord,
  FreeRewardScopeResolution,
  FreeRewardScopeSelectors,
} from "@/lib/store/free-reward-policy";

export const SOURCE = "11111111-1111-4111-8111-111111111111";
export const ACTOR = "22222222-2222-4222-8222-222222222222";
export const REVISION = "33333333-3333-4333-8333-333333333333";
export const PRODUCT = "44444444-4444-4444-8444-444444444444";
export const OTHER_PRODUCT = "55555555-5555-4555-8555-555555555555";
export const COLLECTION = "66666666-6666-4666-8666-666666666666";
export const VARIANT = "77777777-7777-4777-8777-777777777777";
export const OTHER_VARIANT = "88888888-8888-4888-8888-888888888888";
export const EXTRA_VARIANT = "99999999-9999-4999-8999-999999999999";
export const AUDIT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const NEXT_REVISION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const OTHER_ACTOR = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
export const OTHER_SOURCE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
export const TOKEN = "opaque-editor-approval-token";

export function resolvedTarget(
  overrides: Partial<FreeRewardScopeResolution["targets"][number]> = {},
): FreeRewardScopeResolution["targets"][number] {
  return {
    variant_id: VARIANT,
    product_id: PRODUCT,
    collection_id: COLLECTION,
    product_title: "Training shirt",
    product_status: "draft",
    is_active: false,
    catalog_visible: false,
    variant_size: "M",
    variant_color: "Black",
    unit_price_cents: 5900,
    currency: "MYR",
    unit_cost_cents: null,
    ...overrides,
  };
}

export function resolution(
  targets: FreeRewardScopeResolution["targets"] = [resolvedTarget()],
  selectors: FreeRewardScopeSelectors = {
    version: 1,
    product_ids: [PRODUCT],
    collection_ids: [COLLECTION],
  },
  catalogRevision = "a".repeat(64),
): FreeRewardScopeResolution {
  return {
    scope: {
      ...selectors,
      catalog_revision: catalogRevision,
      resolved_targets: targets.map(({ variant_id, product_id, collection_id }) => ({
        variant_id,
        product_id,
        collection_id,
      })),
    },
    targets,
    collections: selectors.collection_ids.map((id) => ({
      id,
      title: "Training essentials",
      slug: "training-essentials",
      status: "draft",
      draft_of: null,
    })),
    target_count: targets.length,
    target_limit: 50,
  };
}

export function approvedPolicy(overrides: Partial<FreeRewardPolicy> = {}): FreeRewardPolicy {
  return {
    enabled: true,
    percent: 5,
    expiry_days: 21,
    currency: "MYR",
    min_margin_bps: 1000,
    targets: [{ variant_id: VARIANT, unit_cost_cents: 875 }],
    cost_evidence: "Owner-approved invoice 1234",
    scope: resolution().scope,
    ...overrides,
  };
}

export function policyRecord(policy = approvedPolicy(), source = SOURCE): FreeRewardPolicyRecord {
  return {
    ...policy,
    scope: policy.scope ?? null,
    source_product_id: source,
    revision: REVISION,
    updated_by: ACTOR,
    updated_at: "2026-11-25T08:00:00.000Z",
  };
}
