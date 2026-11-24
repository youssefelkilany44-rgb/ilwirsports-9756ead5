// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
const principal = vi.hoisted(() => ({ role: "", authenticated: true, host: false, fail: false }));
vi.mock("@/lib/mcp/domains/principal.server", () => ({
  resolveVerifiedPrincipal: vi.fn(async () => {
    if (principal.fail) throw new Error("private backend error");
    return { authenticated: true, staffRole: principal.role || null,
      staffRoles: principal.role ? [principal.role] : [], isHost: principal.host };
  }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { message, code } } }),
  jsonResult: (data: unknown, key: string) => ({ structuredContent: { [key]: data } }),
}));
import { registerOmniRuntimeTools } from "@/lib/mcp/domains/registry";
import { checkToolPayload } from "@/lib/mcp/domains/developer-guidance.server";
import help from "@/lib/mcp/tools/get-tool-help";
import validate from "@/lib/mcp/tools/validate-tool-payload";
import permissions from "@/lib/mcp/tools/get-my-permissions";
const neverRun = vi.fn(() => { throw new Error("must not invoke target"); });
const context = () => ({ isAuthenticated: () => principal.authenticated }) as any;
const fixture = (name: string, inputSchema: Record<string, z.ZodTypeAny>) => ({
  name, description: "fixture", inputSchema, handler: neverRun, annotations: { readOnlyHint: true },
});
const payload = async (name: string, payload_json: string) =>
  await validate.handler({ name, payload_json }, context()) as any;
beforeEach(() => {
  Object.assign(principal, { role: "", authenticated: true, host: false, fail: false });
  neverRun.mockClear();
  registerOmniRuntimeTools([
    fixture("echo", { text: z.string().min(1).max(10) }),
    fixture("admin_select", { table: z.string() }),
    fixture("host_get_roster", { session_id: z.string().uuid() }),
    help, validate, permissions,
  ] as any);
});
describe("Spec038 role-scoped developer preflight", () => {
  it("uses the target's actual schema and never runs the target", async () => {
    const good = await payload("echo", '{"text":"hello"}');
    expect(good.structuredContent.result).toMatchObject({ valid: true, executed: false, issues: [] });
    const invalid = await payload("echo", '{"text":123}');
    expect(invalid.structuredContent.result).toMatchObject({ valid: false, executed: false, issues: [{code:"invalid_type",field:"text"}] });
    expect(neverRun).not.toHaveBeenCalled();
  });
  it("denies hidden and nonexistent tools identically", async () => {
    const a = await payload("admin_select", '{"table":"users"}');
    const b = await payload("does_not_exist", '{}');
    expect(a).toEqual(b);
    expect(a.structuredContent.error.code).toBe("not_found");
    expect(await help.handler({name:"admin_select"},context())).toEqual(await help.handler({name:"does_not_exist"},context()));
  });
  it("allows authorized admin and host metadata only after role resolution", async () => {
    principal.role = "admin";
    const r = await help.handler({name:"admin_select"},context()) as any;
    expect(r.structuredContent.result.input_fields).toEqual(["table"]);
    principal.role = "";
    expect((await help.handler({name:"host_get_roster"},context()) as any).isError).toBe(true);
    principal.host = true;
    expect((await help.handler({name:"host_get_roster"},context()) as any).structuredContent.result.name).toBe("host_get_roster");
  });
  it("reports own role and eligible count without identity or token", async () => {
    const customer = await permissions.handler({},context()) as any;
    expect(customer.structuredContent.result).toMatchObject({staff_roles:[],host_eligible:false,visible_tool_count:4});
    principal.role="admin";
    expect((await permissions.handler({},context()) as any).structuredContent.result.visible_tool_count).toBe(6);
    expect(JSON.stringify(customer)).not.toMatch(/user_id|access_token/);
  });
  it("fails closed on anonymous or failed role resolution", async () => {
    principal.authenticated=false;
    expect((await payload("echo",'{}')).structuredContent.error.code).toBe("unauthenticated");
    principal.authenticated=true; principal.fail=true;
    const r=await payload("echo",'{}');
    expect(r.structuredContent.error.code).toBe("backend_unavailable");
    expect(JSON.stringify(r)).not.toContain("private backend error");
  });
  it("rejects unrecognized fields without returning names or values", async () => {
    const r=await payload("echo",'{"text":"ok","private-key":"private-value"}');
    expect(r.structuredContent.result.valid).toBe(false);
    expect(JSON.stringify(r)).not.toContain("private-key");
    expect(JSON.stringify(r)).not.toContain("private-value");
  });
  it("bounds malformed, deep, wide and unsafe JSON", () => {
    const shape={text:z.string()};
    for (const raw of ["not JSON","[]","null",'{"__proto__":{"polluted":true}}',
      '{"text":'+ "[".repeat(14)+"0"+"]".repeat(14)+"}",
      JSON.stringify({text:Array(1001).fill(0)}), "x".repeat(16001)]) {
      expect(checkToolPayload(raw,shape).valid).toBe(false);
    }
  });
  it("does not echo custom validation messages or nested untrusted paths", () => {
    const r=checkToolPayload('{"text":{"private_field":"secret"}}',{
      text:z.record(z.string().refine(()=>false,"secret custom message")),
    });
    expect(r).toEqual({valid:false,issues:[{code:"custom",field:"text"}]});
  });
  it("preserves existing refinement validation and declared output schemas", () => {
    expect(checkToolPayload('{"text":"http://example.test"}',{text:z.string().refine(s=>s.startsWith("https://"))}).valid).toBe(false);
    for(const tool of [help,validate,permissions]) expect(tool.outputSchema?.result).toBeDefined();
  });
});
