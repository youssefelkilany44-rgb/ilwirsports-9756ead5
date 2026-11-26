export type FreeRewardRecovery =
  | "refresh_scope"
  | "refresh_policy"
  | "retry"
  | "edit"
  | "reconcile";

const failures: Record<string, { message: string; recovery: FreeRewardRecovery }> = {
  FREE_REWARD_SCOPE_STALE: {
    message:
      "Eligible items changed after resolution. Refresh the eligible variants, review every cost, then preview again.",
    recovery: "refresh_scope",
  },
  FREE_REWARD_SCOPE_CATALOG_BUSY: {
    message:
      "The catalog is being edited. Keep this draft and retry the scope resolution or exact approval when it is available.",
    recovery: "retry",
  },
  FREE_REWARD_SCOPE_TARGET_LIMIT: {
    message:
      "This selection contains more than 50 eligible variants. Choose fewer products or narrower collections; no partial scope was approved.",
    recovery: "refresh_scope",
  },
  FREE_REWARD_SCOPE_COLLECTION_UNAVAILABLE: {
    message:
      "A selected collection is no longer available. Review the selected IDs and resolve the scope again.",
    recovery: "refresh_scope",
  },
  FREE_REWARD_SCOPE_PRODUCT_UNAVAILABLE: {
    message:
      "A selected product is unavailable for this paid reward scope. Review its currency, billing type and catalog identity, then resolve again.",
    recovery: "refresh_scope",
  },
  FREE_REWARD_SCOPE_REQUIRED: {
    message:
      "This saved policy has an approved product or collection scope. Reload it and preserve that scope; it cannot be changed into a variant-only policy.",
    recovery: "refresh_policy",
  },
  FREE_REWARD_INVALID_SCOPE: {
    message:
      "The scope is incomplete or does not match the resolver. Resolve the complete selection again before approving costs.",
    recovery: "refresh_scope",
  },
  FREE_REWARD_INVALID_TARGET: {
    message:
      "Each eligible variant needs its own verified whole-cent cost and must still qualify for this reward. Review the targets and resolve again if needed.",
    recovery: "edit",
  },
  FREE_REWARD_DUPLICATE_TARGET: {
    message: "Each target variant may appear only once.",
    recovery: "edit",
  },
  FREE_REWARD_INVALID_POLICY: {
    message: "Review the reward terms and approved costs before previewing again.",
    recovery: "edit",
  },
  FREE_REWARD_COST_APPROVAL_REQUIRED: {
    message:
      "Enabling requires approved costs, target variants, cost evidence and a positive retained margin floor.",
    recovery: "edit",
  },
  FREE_REWARD_STALE_POLICY: {
    message:
      "The saved reward policy changed after this preview. Reload the saved policy and review a new preview.",
    recovery: "refresh_policy",
  },
  FREE_REWARD_ACTOR_BUSY: {
    message:
      "Staff authority is being updated. Keep this request and retry when the update finishes.",
    recovery: "retry",
  },
  FREE_REWARD_POLICY_BUSY: {
    message:
      "This reward policy is being updated. Keep this request and retry when the update finishes.",
    recovery: "retry",
  },
  FREE_REWARD_SOURCE_NOT_FREE: {
    message:
      "This source product is not an available free product. Its saved approved policy can still be disabled without changing other terms.",
    recovery: "edit",
  },
  FREE_REWARD_FORBIDDEN: {
    message: "Admin access is required to read or approve this reward policy.",
    recovery: "edit",
  },
  STAFF_REQUIRED: {
    message: "Admin access is required to read or approve this reward policy.",
    recovery: "edit",
  },
  FREE_REWARD_SCOPE_ISOLATION_UNSUPPORTED: {
    message:
      "Scope approval is unavailable in the current database transaction. Ask the store administrator to check the reward service.",
    recovery: "retry",
  },
  FREE_REWARD_IDEMPOTENCY_CONFLICT: {
    message:
      "This approval does not match its recorded operation. Reconcile the original audit receipt before preparing another approval.",
    recovery: "reconcile",
  },
  FREE_REWARD_SCOPE_UNAVAILABLE: {
    message:
      "The complete eligible scope could not be read. Keep this draft and retry resolution; no costs were inferred.",
    recovery: "retry",
  },
  FREE_REWARD_POLICY_UNAVAILABLE: {
    message: "The saved reward policy could not be read. Keep this draft and retry the read.",
    recovery: "retry",
  },
  FREE_REWARD_CONFIRMATION_UNCERTAIN: {
    message:
      "The reward policy result could not be verified. Keep the exact approval and reconcile its audit receipt before starting another request.",
    recovery: "reconcile",
  },
  confirm_token_invalid: {
    message:
      "This approval token is invalid for the current actor or product. Request a fresh preview.",
    recovery: "edit",
  },
  confirm_token_stale: {
    message:
      "The approval does not match these exact terms. Request a fresh preview and approve it again.",
    recovery: "edit",
  },
  confirm_token_expired: {
    message:
      "This approval expired. If an earlier attempt had an unknown result, reconcile its audit first; otherwise request a fresh preview.",
    recovery: "edit",
  },
  confirm_token_used: {
    message:
      "This approval was already used. Reconcile its audit receipt before starting another request.",
    recovery: "reconcile",
  },
};

export class FreeRewardError extends Error {
  code: string;
  recovery: FreeRewardRecovery;
  constructor(code: string) {
    const known = failures[code] ?? failures.FREE_REWARD_CONFIRMATION_UNCERTAIN;
    super(`${code}: ${known.message}`);
    this.name = "FreeRewardError";
    this.code = code;
    this.recovery = known.recovery;
  }
}

/** Only bounded public error codes are exposed; raw SQL/provider text stays private. */
export function freeRewardErrorDetails(
  error: unknown,
  fallback = "FREE_REWARD_CONFIRMATION_UNCERTAIN",
) {
  const value =
    error && typeof error === "object"
      ? (error as { code?: unknown; message?: unknown; name?: unknown })
      : {};
  const code =
    typeof value.code === "string" && failures[value.code]
      ? value.code
      : (Object.keys(failures).find(
          (key) => typeof value.message === "string" && value.message.includes(key),
        ) ??
        (value.name === "StaffAccessError" || value.message === "Staff access required"
          ? "STAFF_REQUIRED"
          : value.name === "ZodError"
            ? "FREE_REWARD_INVALID_POLICY"
            : fallback));
  return { code, ...(failures[code] ?? failures.FREE_REWARD_CONFIRMATION_UNCERTAIN) };
}
