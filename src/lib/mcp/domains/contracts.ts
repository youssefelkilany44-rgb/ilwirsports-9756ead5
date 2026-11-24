/** OmniCommerce v1 domain contract shared by Agents 1–5.
 * Domain and discoverability metadata NEVER bypass handler authorization.
 */
import type { ToolDefinition } from "@lovable.dev/mcp-js";

export const OMNI_CONTRACT_VERSION = "1.0.0" as const;
export type OmniDomain = "merchant" | "buyer" | "customer" | "developer" | "ai_operations";
export type OmniPrincipal = "anonymous" | "customer" | "host" | "store_manager" |
  "moderator" | "admin" | "super_admin" | "tournament_manager";
export type OmniRisk = "read" | "draft" | "reversible_write" | "irreversible_write" | "financial" | "unknown";
export type OmniConfirmation = "none" | "preview_confirm" | "signed_one_use" | "external_handoff";
export type OmniIdempotency = "read_only" | "operation_key" | "single_use_token" | "provider_ref";
export interface OmniToolRegistration<T extends ToolDefinition<any, any> = ToolDefinition<any, any>> {
  tool: T;
  domain: OmniDomain;
  audience: readonly OmniPrincipal[];
  enforcement: "handler" | "authenticated_user_scope";
  risk: OmniRisk;
  confirmation: OmniConfirmation;
  idempotency: OmniIdempotency;
  ownerLane: "agent1" | "agent2" | "agent3" | "agent4" | "agent5";
  version: string;
  description: string;
  workflow?: string;
  deprecatedAliasFor?: string;
}
export interface OmniDomainModule<T extends ToolDefinition<any, any> = ToolDefinition<any, any>> {
  domain: OmniDomain;
  version: string;
  tools: readonly OmniToolRegistration<T>[];
}
export type OmniErrorCode =
  | "unauthenticated" | "not_permitted" | "forbidden" | "invalid_input"
  | "not_found" | "conflict" | "backend_unavailable" | "timeout"
  | "rate_limited" | "confirmation_required" | "confirmation_stale"
  | "idempotency_conflict" | "incomplete_result" | "unavailable";
export interface OmniToolError {
  code: OmniErrorCode;
  message: string;
  retryable: boolean;
  request_id: string;
  hint?: string;
  operation_status?: "unknown" | "pending" | "completed" | "failed";
}
export interface OmniPage<T> {
  items: T[];
  next_cursor: string | null;
  complete: boolean;
}
export interface OmniOperationReceipt {
  operation_id: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | "unknown";
  request_id: string;
  receipt_id?: string;
  updated_at: string;
}
export interface OmniInvocationContext {
  request_id: string;
  principal_id: string | null;
  scopes: readonly string[];
  roles_verified_at: string | null;
}
export interface OmniToolResponse<T> {
  schema_version: typeof OMNI_CONTRACT_VERSION;
  request_id: string;
  result?: T;
  error?: OmniToolError;
}
