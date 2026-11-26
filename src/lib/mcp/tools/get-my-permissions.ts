import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { developerPrincipal } from "../domains/developer-guidance.server";
import { getVisibleOmniTools, omniRegisteredSnapshot } from "../domains/registry";
import { OMNI_CONTRACT_VERSION } from "../domains/contracts";
import { errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_my_permissions",
  title: "Inspect your verified ILWIR role eligibility",
  description: "Read-only. Resolve the caller's current staff roles and host eligibility using the existing authenticated RLS and role resolver. Reports role-visible tool count, not access to any particular order, session, payment or private record.",
  inputSchema: {},
  outputSchema: { result: z.object({
    schema_version: z.literal(OMNI_CONTRACT_VERSION), staff_roles: z.array(z.string()),
    host_eligible: z.boolean(), visible_tool_count: z.number().int().nonnegative(),
    checked_at: z.string().datetime(), note: z.string(),
  }) },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    try {
      const principal = await developerPrincipal(ctx);
      if (!principal) return errorResult("Sign in to inspect your permissions.", "unauthenticated");
      return jsonResult({
        schema_version: OMNI_CONTRACT_VERSION, staff_roles: [...principal.staffRoles].sort(),
        host_eligible: principal.isHost,
        visible_tool_count: getVisibleOmniTools(omniRegisteredSnapshot(), principal).length,
        checked_at: new Date().toISOString(),
        note: "Role eligibility only. Each operation still enforces ownership, RLS, action-specific permission and confirmation.",
      }, "result");
    } catch { return errorResult("Current permissions could not be verified.", "backend_unavailable"); }
  },
});
