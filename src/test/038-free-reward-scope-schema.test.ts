import { describe, expect, it } from "vitest";
import {
  freeRewardScopeResolveSchema,
  freeRewardScopeSnapshotSchema,
  freeRewardScopeResolutionSchema,
  freeRewardPolicySchema,
  freeRewardPolicyDraftSchema,
  freeRewardRecordSchema,
  freeRewardPolicyBlockers,
  freeRewardPolicyFromRecord,
} from "@/lib/store/free-reward-policy";
import {
  approvedPolicy,
  policyRecord,
  resolution,
  resolvedTarget,
  SOURCE,
  PRODUCT,
  OTHER_PRODUCT,
  COLLECTION,
  VARIANT,
  OTHER_VARIANT,
} from "./fixtures/free-reward-scope";

describe("free reward scope wire schemas", () => {
  it("normalizes only selector requests and refuses caller-supplied resolved metadata", () => {
    const upper = "ABCDEFAB-ABCD-4BCD-8BCD-ABCDEFABCDEF";
    const request = {
      source_product_id: SOURCE,
      currency: "MYR",
      scope: { version: 1, product_ids: [upper, PRODUCT], collection_ids: [] },
    };
    expect(freeRewardScopeResolveSchema.parse(request).scope.product_ids).toEqual([
      PRODUCT,
      upper.toLowerCase(),
    ]);
    expect(
      freeRewardScopeResolveSchema.safeParse({
        ...request,
        scope: { ...request.scope, catalog_revision: "a".repeat(64), resolved_targets: [] },
      }).success,
    ).toBe(false);
    expect(freeRewardScopeResolveSchema.safeParse({ ...request, actor: SOURCE }).success).toBe(
      false,
    );
  });

  it("refuses whole-catalog empty selection, duplicate/case-duplicate IDs, invalid IDs and selectors over the bound", () => {
    const request = {
      source_product_id: SOURCE,
      currency: "MYR",
      scope: { version: 1, product_ids: [], collection_ids: [] },
    };
    expect(freeRewardScopeResolveSchema.safeParse(request).success).toBe(false);
    for (const ids of [
      [PRODUCT, PRODUCT],
      ["ABCDEFAB-ABCD-4BCD-8BCD-ABCDEFABCDEF", "abcdefab-abcd-4bcd-8bcd-abcdefabcdef"],
      ["unknown product"],
      Array(51).fill(PRODUCT),
    ]) {
      expect(
        freeRewardScopeResolveSchema.safeParse({
          ...request,
          scope: { ...request.scope, product_ids: ids },
        }).success,
      ).toBe(false);
    }
  });

  it("accepts the complete SQL envelope with unknown costs and real draft collection/product statuses", () => {
    expect(freeRewardScopeResolutionSchema.parse(resolution())).toEqual(resolution());
    expect(
      freeRewardScopeResolutionSchema.parse(resolution()).targets[0].unit_cost_cents,
    ).toBeNull();
  });

  it("rejects truncated counts, omitted collection details, invented costs and identity mismatches", () => {
    const valid = resolution();
    const invalid = [
      { ...valid, target_count: 2 },
      { ...valid, target_limit: 100 },
      { ...valid, targets: [] },
      { ...valid, collections: [] },
      { ...valid, targets: [{ ...valid.targets[0], unit_cost_cents: 0 }] },
      { ...valid, targets: [{ ...valid.targets[0], product_id: OTHER_PRODUCT }] },
      { ...valid, scope: { ...valid.scope, resolved_targets: [] } },
    ];
    for (const result of invalid)
      expect(freeRewardScopeResolutionSchema.safeParse(result).success).toBe(false);
  });

  it("requires canonical snapshot order and valid selected-product or collection provenance", () => {
    const valid = resolution([
      resolvedTarget(),
      resolvedTarget({ variant_id: OTHER_VARIANT, product_id: OTHER_PRODUCT }),
    ]);
    expect(freeRewardScopeSnapshotSchema.safeParse(valid.scope).success).toBe(true);
    expect(
      freeRewardScopeSnapshotSchema.safeParse({
        ...valid.scope,
        resolved_targets: [...valid.scope.resolved_targets].reverse(),
      }).success,
    ).toBe(false);
    expect(
      freeRewardScopeSnapshotSchema.safeParse({
        ...valid.scope,
        resolved_targets: [valid.scope.resolved_targets[0], valid.scope.resolved_targets[0]],
      }).success,
    ).toBe(false);
    expect(
      freeRewardScopeSnapshotSchema.safeParse({
        ...valid.scope,
        collection_ids: [],
        resolved_targets: [
          { variant_id: VARIANT, product_id: OTHER_PRODUCT, collection_id: COLLECTION },
        ],
      }).success,
    ).toBe(false);
  });

  it("requires the exact complete approved target set in resolver order", () => {
    const result = resolution([resolvedTarget(), resolvedTarget({ variant_id: OTHER_VARIANT })]);
    const policy = approvedPolicy({
      scope: result.scope,
      targets: [
        { variant_id: VARIANT, unit_cost_cents: 0 },
        { variant_id: OTHER_VARIANT, unit_cost_cents: 500 },
      ],
    });
    expect(freeRewardPolicySchema.parse(policy)).toEqual(policy);
    for (const targets of [
      policy.targets.slice(0, 1),
      [...policy.targets].reverse(),
      [policy.targets[0], policy.targets[0]],
      [...policy.targets, { variant_id: SOURCE, unit_cost_cents: 1 }],
    ]) {
      expect(freeRewardPolicySchema.safeParse({ ...policy, targets }).success).toBe(false);
    }
    expect(
      freeRewardPolicySchema.safeParse({
        ...policy,
        targets: [{ ...policy.targets[0], product_id: PRODUCT }, policy.targets[1]],
      }).success,
    ).toBe(false);
  });

  it("keeps unknown local costs nullable while the write contract rejects null, negatives, fractions and nonfinite values", () => {
    const draft = approvedPolicy({ targets: [{ variant_id: VARIANT, unit_cost_cents: 0 }] });
    expect(
      freeRewardPolicyDraftSchema.parse({
        ...draft,
        targets: [{ variant_id: VARIANT, unit_cost_cents: null }],
      }).targets[0].unit_cost_cents,
    ).toBeNull();
    for (const cost of [null, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 1000000000]) {
      expect(
        freeRewardPolicySchema.safeParse({
          ...draft,
          targets: [{ variant_id: VARIANT, unit_cost_cents: cost }],
        }).success,
      ).toBe(false);
    }
    expect(freeRewardPolicySchema.parse(draft).targets[0].unit_cost_cents).toBe(0);
  });

  it("allows a disabled empty resolved scope but does not enable it", () => {
    const empty = approvedPolicy({
      enabled: false,
      scope: resolution([]).scope,
      targets: [],
      min_margin_bps: 0,
      cost_evidence: "",
    });
    expect(freeRewardPolicyBlockers(freeRewardPolicySchema.parse(empty))).toEqual([]);
    expect(freeRewardPolicyBlockers({ ...empty, enabled: true })).toContain(
      "Enabling requires approved costs, target variants and a positive retained margin floor.",
    );
  });

  it("normalizes absent legacy scope only in records and keeps old signed writes exactly seven fields", () => {
    const legacy = approvedPolicy();
    delete legacy.scope;
    const { scope: absent, ...oldReceipt } = policyRecord(legacy);
    expect(freeRewardRecordSchema.parse(oldReceipt)).toEqual(
      freeRewardRecordSchema.parse({ ...oldReceipt, scope: null }),
    );
    expect(freeRewardRecordSchema.parse(oldReceipt).scope).toBeNull();
    expect(freeRewardPolicySchema.parse(legacy)).not.toHaveProperty("scope");
    expect(freeRewardPolicyFromRecord(freeRewardRecordSchema.parse(oldReceipt))).toEqual(legacy);
  });

  it("preserves approved evidence bytes so an exact disable does not become a changed policy", () => {
    const raw = approvedPolicy({ cost_evidence: "  approved invoice evidence  " });
    expect(freeRewardPolicySchema.parse(raw).cost_evidence).toBe(raw.cost_evidence);
    expect(
      freeRewardPolicyFromRecord(freeRewardRecordSchema.parse(policyRecord(raw))).cost_evidence,
    ).toBe(raw.cost_evidence);
    expect(freeRewardPolicyBlockers({ ...raw, cost_evidence: "       " })).not.toEqual([]);
  });
});
