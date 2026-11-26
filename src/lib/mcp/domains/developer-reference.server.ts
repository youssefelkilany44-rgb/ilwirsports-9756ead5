import { z } from "zod";
import type { ToolContext } from "@lovable.dev/mcp-js";
import manifest from "../../../../.lovable/mcp/manifest.json";
import { OMNI_CONTRACT_VERSION } from "./contracts";
import { developerPrincipal, visibleDefinition } from "./developer-guidance.server";
import { getVisibleOmniTools, omniRegisteredSnapshot } from "./registry";
import { errorResult, jsonResult } from "../tools/_admin";

type Principal = NonNullable<Awaited<ReturnType<typeof developerPrincipal>>>;
const version = OMNI_CONTRACT_VERSION;
export const domainSchema = z.enum(["merchant","buyer","customer","developer","ai_operations"]);
type WireTool = { name: string; inputSchema?: { properties?: Record<string, unknown> }; outputSchema?: unknown };
const wire = new Map<string, WireTool>((manifest.mcp.tools as WireTool[]).map(t => [t.name, t]));
export const docVersion = version + "/registered-tools-v1";
export const toolReference = z.object({
  id: z.string(), title: z.string(), description: z.string(), domain: domainSchema,
  access: z.string(), risk: z.string(), read_only: z.boolean(), input_fields: z.array(z.string()),
  output_schema_declared: z.boolean(), authority: z.string(), resource_scope: z.string(),
  confirmation: z.string().nullable(), idempotency: z.string().nullable(),
});
export function references(principal: Principal) {
  return getVisibleOmniTools(omniRegisteredSnapshot(), principal).flatMap(meta => {
    const visible = visibleDefinition(meta.name, principal);
    if (!visible) return [];
    return [{
      id: "tool:" + meta.name, title: meta.title, description: meta.description, domain: meta.domain,
      access: meta.access, risk: meta.risk, read_only: meta.read_only,
      input_fields: Object.keys(visible.definition.inputSchema ?? {}).sort(),
      output_schema_declared: visible.definition.outputSchema !== undefined,
      authority: meta.authority ?? "unverified", resource_scope: meta.resource_scope ?? "unverified",
      confirmation: meta.confirmation ?? null, idempotency: meta.idempotency ?? null,
    }];
  }).sort((a,b) => a.id.localeCompare(b.id));
}
export function schemaFor(name: string, principal: Principal) {
  const visible = visibleDefinition(name, principal);
  if (!visible) return null;
  const entry = wire.get(name);
  if (!entry) throw new Error("manifest unavailable");
  const fields = Object.keys(visible.definition.inputSchema ?? {}).sort();
  const manifestFields = Object.keys(entry.inputSchema?.properties ?? {}).sort();
  if (JSON.stringify(fields) !== JSON.stringify(manifestFields) ||
      Boolean(visible.definition.outputSchema) !== Boolean(entry.outputSchema)) {
    throw new Error("manifest drift");
  }
  // Only exact SDK-generated schemas, never database tables or private rows.
  return { input_schema_json: JSON.stringify(entry.inputSchema),
    output_schema_json: entry.outputSchema ? JSON.stringify(entry.outputSchema) : null };
}
export const recovery = "Use discovery to obtain genuine identifiers. Validate arguments, then call the protected handler. For uncertain writes read status/audit before retry; do not assume success from a timeout.";
export const aliases = [
  { capability:"list_store_capabilities", tool:"omni_discover_capabilities", caveat:"Use domain=merchant; role-visible source registry only." },
  { capability:"list_tools_by_domain", tool:"omni_discover_capabilities", caveat:"Use domain and cursor; same registry." },
  { capability:"diagnose_tool_error", tool:"omni_get_error_playbook", caveat:"Stable code guidance, not a live incident diagnosis." },
  { capability:"get_mcp_health", tool:"get_mcp_health", caveat:"Current authenticated invocation only; not another connector or a provider health check." },
  { capability:"store_get_feature_flags", tool:"admin_feature_flags", caveat:"Use action=list and bounded pagination; administrator only." },
] as const;
export async function readDeveloper(ctx: ToolContext, run: (principal: Principal) => unknown | Promise<unknown>) {
  try {
    const principal = await developerPrincipal(ctx);
    if (!principal) return errorResult("Sign in to use developer reference.", "unauthenticated");
    const result = await run(principal);
    if (result === null) return errorResult("Reference unavailable for this account.", "not_found");
    return jsonResult(result, "result");
  } catch { return errorResult("Developer reference unavailable. Refresh discovery and retry.", "backend_unavailable"); }
}
export function visibleAliases(principal: Principal) {
  return aliases.filter(a => visibleDefinition(a.tool,principal));
}
export const annotation = { readOnlyHint: true, idempotentHint: true, openWorldHint: false } as const;
