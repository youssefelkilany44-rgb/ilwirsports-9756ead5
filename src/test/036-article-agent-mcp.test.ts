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
    expect(source).toContain("planning_memory:");
    expect(source).toContain("weekly_admin_reports:");
    expect(source).toContain('sb.from("article_agent_memory")');
    expect(source).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
  });
  it("shows authored product drafts in private diagnostics without adopting or publishing them", () => {
    const source = read("lib/article-agent-status.functions.ts");
    const dashboard = read("routes/admin.article-agent.tsx");
    expect(source).toContain("await assertAdmin(");
    expect(source).toContain('.eq("status", "draft")');
    expect(source).toContain('.not("product_id", "is", null)');
    expect(source).toContain('m.auto === true && m.article_agent === "product"');
    expect(source).toContain("Manual or legacy draft protected from autonomous body edits and publication");
    expect(source).not.toContain('.update(');
    expect(source).not.toContain('.insert(');
    expect(dashboard).toContain("Authored drafts outside autopilot");
    expect(dashboard).toContain("Inspect facts");
    expect(dashboard).toContain("data.manualDrafts.map");
  });

  it("offers a scoped, admin-only MCP planning action wired into the next scheduled run", () => {
    const mcp = read("lib/mcp/tools/admin-article-agent-plan.ts");
    const index = read("lib/mcp/index.ts");
    const publisher = read("lib/article-autopilot.server.ts");
    const manifest = JSON.parse(readFileSync(resolve(__dirname, "../../.lovable/mcp/manifest.json"), "utf8"));
    expect(index).toContain("adminArticleAgentPlanTool,");
    expect(index).toContain('from "./tools/admin-article-agent-plan"');
    expect(mcp.indexOf("const guard = await requireAdmin(ctx)")).toBeLessThan(mcp.indexOf("const sb = supabaseServiceRole()"));
    expect(mcp).toContain('source.status !== "published"');
    expect(mcp).toContain('last_action: "owner_priority"');
    expect(mcp).not.toContain("runAutopilotTick(");
    expect(mcp).not.toContain('status: "published",');
    // R227 also queues genuinely published products through the same quality-gated worker.
    // Keep the owner-priority path AND the guarded product-publish event discoverable.
    expect(publisher).toContain('in("last_action", ["owner_priority", "product_published"])');
    expect(manifest.mcp.tools.find((t: any) => t.name === "admin_article_agent_plan")?.annotations?.readOnlyHint).toBe(false);
  });

  it("never gives MCP callers an unguarded publish or generator action", () => {
    const source = read("lib/mcp/tools/admin-article-agent-status.ts");
    expect(source).not.toContain("runAutopilotTick(");
    expect(source).not.toContain(".update(");
    expect(source).not.toContain(".insert(");
    expect(source).not.toContain(".delete(");
  });
});
