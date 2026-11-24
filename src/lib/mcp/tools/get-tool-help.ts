import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { developerPrincipal, visibleDefinition, toolNameSchema } from "../domains/developer-guidance.server";
import { OMNI_CONTRACT_VERSION } from "../domains/contracts";
import { errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_tool_help",
  title: "Get help for an authorized ILWIR tool",
  description: "Read-only. Inspect a registered tool's role eligibility, input fields, declared output coverage and action guidance. Use the exact MCP tools/list inputSchema for parameter types; this never grants resource access or executes the tool.",
  inputSchema: { name: toolNameSchema },
  outputSchema: { result: z.object({
    schema_version: z.literal(OMNI_CONTRACT_VERSION), name: z.string(), description: z.string(),
    domain: z.string(), access: z.string(), risk: z.string(), read_only: z.boolean(),
    input_fields: z.array(z.string()), output_schema_declared: z.boolean(),
    authority: z.string(), resource_scope: z.string(), confirmation: z.string().nullable(),
    idempotency: z.string().nullable(), note: z.string(),
  }) },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ name }, ctx) => {
    try {
      const principal = await developerPrincipal(ctx);
      if (!principal) return errorResult("Sign in to inspect tool help.", "unauthenticated");
      const visible = visibleDefinition(name, principal);
      if (!visible) return errorResult("Tool unavailable for this account.", "not_found");
      const { meta, definition } = visible;
      return jsonResult({
        schema_version: OMNI_CONTRACT_VERSION, name: meta.name, description: meta.description,
        domain: meta.domain, access: meta.access, risk: meta.risk, read_only: meta.read_only,
        input_fields: Object.keys(definition.inputSchema ?? {}).sort(),
        output_schema_declared: definition.outputSchema !== undefined,
        authority: meta.authority ?? "unverified", resource_scope: meta.resource_scope ?? "unverified",
        confirmation: meta.confirmation ?? null, idempotency: meta.idempotency ?? null,
        note: "Metadata only. Unknown confirmation or idempotency is not permission to write. Use tools/list and the protected handler; verify actual receipts.",
      }, "result");
    } catch { return errorResult("Tool help unavailable. Retry discovery.", "backend_unavailable"); }
  },
});
