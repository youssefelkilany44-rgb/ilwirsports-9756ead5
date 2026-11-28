// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createOAuthGrantApi, parseOAuthGrants } from "@/lib/mcp-oauth-grants.server";
const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const config = { issuer: "https://project.example", apiKey: "test", authorization: "Bearer test" };
const payload = [{client:{id:a},granted_at:"2026-11-29"}, {client:{id:b}}];
describe("R118 durable grant management", () => {
  it("reads only supported Auth grant metadata", async () => {
    const transport = vi.fn(async () => Response.json(payload));
    const api = createOAuthGrantApi(config, transport);
    expect(await api.list()).toEqual([{client_id:a,granted_at:"2026-11-29"},{client_id:b,granted_at:null}]);
    expect(transport).toHaveBeenCalledWith(new URL("https://project.example/auth/v1/user/oauth/grants"), expect.objectContaining({method:"GET",redirect:"error",cache:"no-store"}));
  });
  it("fails closed rather than treating an invalid or unavailable grant list as disconnected", async () => {
    for(const invalid of [null,{},[{client:{id:"invalid"}}]]) expect(()=>parseOAuthGrants(invalid)).toThrow();
    const transport = vi.fn(async () => new Response(null,{status:503}));
    await expect(createOAuthGrantApi(config,transport).list()).rejects.toThrow("unavailable");
    expect(()=>createOAuthGrantApi({...config,authorization:""})).toThrow();
  });
  it("revokes only grants returned for the authenticated account through Auth's API", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(payload)).mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(new Response(null,{status:204}));
    expect(await createOAuthGrantApi(config,transport).revokeAll()).toBe(2);
    expect(transport.mock.calls.slice(1).map(([url,init])=>[String(url),init?.method])).toEqual([[ "https://project.example/auth/v1/user/oauth/grants?client_id="+a,"DELETE"],["https://project.example/auth/v1/user/oauth/grants?client_id="+b,"DELETE"]]);
  });
  it("does not claim complete revocation after partial failure", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(payload)).mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(new Response(null,{status:503}));
    await expect(createOAuthGrantApi(config,transport).revokeAll()).rejects.toThrow("Some authorizations");
  });
});