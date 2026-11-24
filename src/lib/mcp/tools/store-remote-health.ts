import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { jsonResult, errorResult } from "./_admin";
import { resolveVerifiedPrincipal } from "../domains/principal.server";
import { merchantCapabilitySnapshot } from "../remote-commerce-capabilities";
import {getVisibleOmniTools,omniRegisteredSnapshot} from "../domains/registry";

/**
 * An authenticated, permission-checked, read-only diagnostic.
 * Unlike echo, a success also proves the caller's OAuth identity can complete
 * a live staff role query. It cannot prove other tools work or that a PC-off
 * test has occurred. Do not return tokens, user ids or secret configuration.
 */
export default defineTool({
  name: "store_remote_health",
  title: "Store remote MCP connection and capability health",
  description:
    "Staff-only read-only check of the connected remote MCP server, current actor's merchant role and role-visible registered examples from the 16 source capability families. Use this after Echo or connector reconnection. A successful result proves only this authenticated tool invocation; family tool names are source-level candidates, NOT promises that other clients have installed them, that writes work or that PC-off acceptance passed. For 401 reconnect OAuth, 403 obtain an authorized merchant role; for connector-internal errors refresh/reinstall only the failing connector alias, preserving the working ilwir connection.",
  inputSchema: {
    include_capabilities: z.boolean().default(true),
  },
  outputSchema: { remote_health: z.object({
    schema_version: z.literal("1.0.0"),
    result: z.literal("authenticated_staff_remote_handler_executed"),
    checked_at_utc: z.string().datetime(),
    resource: z.literal("https://ilwirsports.app/mcp"),
    actor_role: z.string(),
    oauth_role_check: z.literal("passed"),
    granted_oauth_scopes: z.array(z.string()).max(30),
    scope_enforcement: z.literal("ROLE_ONLY_CURRENTLY; PER_FAMILY_SCOPE_CONTRACT_NOT_PROVEN"),
    connectivity_scope: z.literal("THIS_TOOL_ONLY"),
    hosted_pc_off_acceptance: z.literal("NOT_TESTED"),
    capabilities: z.array(z.object({
      family: z.string(), source_tool_examples: z.array(z.string()),
      source_defined: z.boolean(), remote_write_verified: z.literal(false),
      pc_off_execution_verified: z.literal(false), remaining_acceptance: z.string(),
    })).optional(),
    next_steps: z.object({other_tools:z.string(),alias_error:z.string(),high_risk:z.string()}),
  }) },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ include_capabilities }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    let capabilities: ReturnType<typeof merchantCapabilitySnapshot> | undefined;
    if (include_capabilities) {
      try {
        const principal = await resolveVerifiedPrincipal(ctx,true);
        if (!principal.authenticated || !principal.staffRoles.includes(guard.role)) throw new Error("role mismatch");
        const visible = new Set(getVisibleOmniTools(omniRegisteredSnapshot(),principal).map(t=>t.name));
        capabilities = merchantCapabilitySnapshot(visible);
      } catch {
        return errorResult("Current role/host permissions could not be verified. Retry health check.","backend_unavailable");
      }
    }
    return jsonResult({
      schema_version: "1.0.0",
      result: "authenticated_staff_remote_handler_executed",
      checked_at_utc: new Date().toISOString(),
      resource: "https://ilwirsports.app/mcp",
      actor_role: guard.role,
      oauth_role_check: "passed",
      // From the verified SDK ToolContext, not from untrusted caller input.
      // OAuth scopes are authorization metadata, not access tokens or secrets.
      granted_oauth_scopes: (ctx.getScopes?.() ?? [])
        .filter((scope) => typeof scope === "string" && /^[a-zA-Z0-9:._/-]{1,100}$/.test(scope))
        .slice(0, 30),
      scope_enforcement: "ROLE_ONLY_CURRENTLY; PER_FAMILY_SCOPE_CONTRACT_NOT_PROVEN",
      connectivity_scope: "THIS_TOOL_ONLY",
      hosted_pc_off_acceptance: "NOT_TESTED",
      capabilities,
      next_steps: {
        other_tools: "Call each desired tool from an authenticated remote client; check its own permissions, preview, confirmation and audit receipt.",
        alias_error: "If ilwir works but ilwirsports fails on Echo, inspect the duplicate connector installation and OAuth registration, without removing ilwir.",
        high_risk: "Money, inventory overrides, publishing, refunds and campaigns require separately approved actions.",
      },
    }, "remote_health");
  },
});
