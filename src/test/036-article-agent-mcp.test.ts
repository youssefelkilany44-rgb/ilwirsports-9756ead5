import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("Spec036 Article Agent MCP read-only interface", () => {
  it("is actually registered and advertised to assistants", () => {
    const index = read("lib/mcp/index.ts");
    expect(index).toContain("adminArticleAgentStatusTool,");
    expect(index).toContain('from "./tools/admin-article-agent-status"');
    expect(index).toContain("Call admin_article_agent_status (read-only)");
    const manifest = JSON.parse(readFileSync(resolve(__dirname, "../../.lovable/mcp/manifest.json"), "utf8"));
    const declared = manifest.mcp.tools.find((tool: { name: string }) => tool.name === "admin_article_agent_status");
    expect(declared).toBeTruthy();
    expect(declared.annotations.readOnlyHint).toBe(true);
  });
  it("requires admin before constructing the service role client or querying private job data", () => {
    const source = read("lib/mcp/tools/admin-article-agent-status.ts");
    const guard = source.indexOf("const guard = await requireAdmin(ctx)");
    const check = source.indexOf("if (!guard.ok) return guardError(guard)");
    const service = source.indexOf("const sb = supabaseServiceRole()");
    expect(guard).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(guard);
    expect(service).toBeGreaterThan(check);
    expect(source).toContain("readOnlyHint: true");
    expect(source).toContain('cron_status: "not_independently_verified"');
    expect(source).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
  });
  it("never gives MCP callers an unguarded publish or generator action", () => {
    const source = read("lib/mcp/tools/admin-article-agent-status.ts");
    expect(source).not.toContain("runAutopilotTick(");
    expect(source).not.toContain(".update(");
    expect(source).not.toContain(".insert(");
    expect(source).not.toContain(".delete(");
  });
});
