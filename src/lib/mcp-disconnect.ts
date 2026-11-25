/** Receipts from the authorization provider, not a claim about live access JWTs. */
export type McpDisconnectResult = {
  outcome: "revoked" | "no_active_grants" | "incomplete" | "unverified" | "not_applied";
  scope: "current_user_active_grants";
  selected: number | null;
  /** Only DELETE responses with the provider's documented 204 acknowledgement. */
  revoked: number;
  /** Active grants observed in the latest complete provider list, or unknown. */
  remaining: number | null;
  observation: "initial" | "after_attempt" | "unavailable";
  clients: Array<{
    client_id: string;
    receipt: "acknowledged" | "not_found" | "unverified" | "not_attempted";
    active_after: boolean | null;
  }>;
  reason:
    | "invalid_context"
    | "configuration_unavailable"
    | "grant_list_unavailable"
    | "readback_unavailable"
    | "provider_not_acknowledged"
    | "grants_remaining"
    | null;
  access_tokens: "may_remain_valid_until_expiry";
};

export type McpDisconnectInput = { expectedUserId: string };

export function parseMcpDisconnectInput(value: unknown): McpDisconnectInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Unable to verify the account for this disconnect request.");
  }
  const input = value as Record<string, unknown>;
  if (
    Object.keys(input).length !== 1 ||
    typeof input.expectedUserId !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.expectedUserId)
  ) {
    throw new Error("Unable to verify the account for this disconnect request.");
  }
  return { expectedUserId: input.expectedUserId };
}
