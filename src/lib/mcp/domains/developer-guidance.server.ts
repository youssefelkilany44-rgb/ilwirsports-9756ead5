import { z } from "zod";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { resolveVerifiedPrincipal } from "./principal.server";
import { getVisibleOmniTools, omniRegisteredSnapshot, visibleOmniDefinition } from "./registry";

export const toolNameSchema = z.string().regex(/^[a-z][a-z0-9_]{0,99}$/);
export async function developerPrincipal(ctx: ToolContext) {
  if (!ctx.isAuthenticated()) return null;
  const principal = await resolveVerifiedPrincipal(ctx, true);
  if (principal.authenticated !== true) throw new Error("unverified principal");
  return principal;
}
export function visibleDefinition(name: string, principal: Awaited<ReturnType<typeof resolveVerifiedPrincipal>>) {
  const meta = getVisibleOmniTools(omniRegisteredSnapshot(), principal).find(t => t.name === name);
  const definition = meta && visibleOmniDefinition(name, principal);
  return meta && definition ? { meta, definition } : null;
}

// Never return argument values, user-controlled property names or raw Zod messages.
export function checkSchemaPayload(raw: string, schema: z.ZodTypeAny, allowedFields: readonly string[], limits={maxChars:16000,maxNodes:1000,maxDepth:12}) {
  const bad = (code: string) => ({ valid: false, issues: [{ code, field: null as string | null }] });
  if (raw.length > limits.maxChars || new TextEncoder().encode(raw).length > limits.maxChars) return bad("payload_too_large");
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return bad("invalid_json"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) return bad("object_required");
  let nodes = 0;
  const stack: Array<[unknown, number]> = [[value, 0]];
  while (stack.length) {
    const [node, depth] = stack.pop()!;
    if (++nodes > limits.maxNodes || depth > limits.maxDepth) return bad("payload_too_complex");
    if (node && typeof node === "object") {
      for (const [key, child] of Object.entries(node)) {
        if (["__proto__", "constructor", "prototype"].includes(key)) return bad("unsafe_property");
        stack.push([child, depth + 1]);
      }
    }
  }
  try {
    // Strict at the top-level: catch typos that SDK object parsing may strip.
    // This validates the actual declared raw shape; it does not invoke a handler.
    const result = schema.safeParse(value);
    if (result.success) return { valid: true, issues: [] };
    return { valid: false, issues: result.error.issues.slice(0, 20).map(issue => ({
      code: issue.code,
      field: typeof issue.path[0] === "string" && allowedFields.includes(issue.path[0]) ? issue.path[0] : null,
    })) };
  } catch { return bad("schema_validation_unavailable"); }
}

export function checkToolPayload(raw: string, shape: z.ZodRawShape) {
  return checkSchemaPayload(raw, z.object(shape).strict(), Object.keys(shape));
}