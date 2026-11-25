import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { checkToolPayload, developerPrincipal, visibleDefinition, toolNameSchema } from "../domains/developer-guidance.server";
import { OMNI_CONTRACT_VERSION } from "../domains/contracts";
import { errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "validate_tool_payload",
  title: "Validate arguments without executing an ILWIR tool",
  description: "Read-only preflight for a role-visible registered tool. Pass the proposed arguments as a JSON object string (up to 16000 characters). Checks the actual input shape and rejects unknown top-level fields; never executes, echoes values, approves a mutation, or verifies business rules.",
  inputSchema: { name: toolNameSchema, payload_json: z.string().max(16000) },
  outputSchema: { result: z.object({
    schema_version: z.literal(OMNI_CONTRACT_VERSION), name: z.string(), valid: z.boolean(),
    issues: z.array(z.object({ code: z.string(), field: z.string().nullable() })).max(20),
    executed: z.literal(false), note: z.string(),
  }) },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ name, payload_json }, ctx) => {
    try {
      const principal = await developerPrincipal(ctx);
      if (!principal) return errorResult("Sign in to validate arguments.", "unauthenticated");
      const visible = visibleDefinition(name, principal);
      if (!visible) return errorResult("Tool unavailable for this account.", "not_found");
      const checked = checkToolPayload(payload_json, visible.definition.inputSchema ?? {});
      return jsonResult({
        schema_version: OMNI_CONTRACT_VERSION, name, ...checked, executed: false,
        note: "Schema-only preflight; handler authorization, resource ownership, business rules, confirmation and actual operation receipts remain required.",
      }, "result");
    } catch { return errorResult("Argument validation unavailable.", "backend_unavailable"); }
  },
});
