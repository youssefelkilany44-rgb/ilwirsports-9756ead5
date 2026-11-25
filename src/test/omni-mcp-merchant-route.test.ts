import {describe,it,expect} from "vitest";
import {merchantRoute} from "@/lib/mcp/merchant-route";
describe("merchant route boundary before generated SDK routes",()=>{
  it("dispatches only canonical routes",()=>{
    expect(merchantRoute("/mcp")).toEqual({kind:"mcp"});
    expect(merchantRoute("/.mcp/list-tools")).toEqual({kind:"list"});
    expect(merchantRoute("/.mcp/invoke-tool/admin_select")).toEqual({kind:"invoke",tool:"admin_select"});
  });
  it.each(["/mcp/","/MCP","/%6dcp","//mcp","/.MCP/list-tools","/.mcp/list-tools/","/.mcp/invoke-tool/admin%5fselect","/%2emcp/list-tools","/.mcp/invoke-tool/a/b","/.mcp/invoke-tool/","/.mcp"] )("rejects noncanonical merchant path %s",path=>{
    expect(merchantRoute(path)).toEqual({kind:"reject"});
  });
  it.each(["/api/ucp/mcp","/.well-known/oauth-protected-resource","/auth/callback","/store","/mcp-demo"])("preserves unrelated endpoint %s",path=>{
    expect(merchantRoute(path)).toBeNull();
  });
});
