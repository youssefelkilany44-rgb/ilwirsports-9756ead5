import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Live 2026-10-20: `admin_get_channel_feed_status` advertised
 *   https://ilwirsports.app/api/public/feeds/{google.xml,meta.csv,tiktok.csv}
 * and every one returned 404 (text/html). The feeds are served at
 *   /api/public/store-feed/{google.xml,meta.csv,tiktok.csv}
 * (the admin settings page and the route files use that path). The MCP tool
 * is the one a merchant is told to submit, so its URLs must resolve.
 */

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(async () => ({ ok: true })),
  guardError: vi.fn(),
  errorResult: vi.fn((message: string, code: string) => ({ message, code, isError: true })),
  jsonResult: vi.fn((payload: unknown) => ({ payload })),
  loadFeedItems: vi.fn(async ():Promise<{items:{id:string}[];skipped:{reason:string}[];error:null|string}> => ({ items: [{ id: "a" }], skipped: [], error: null })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: mocks.errorResult,
  jsonResult: mocks.jsonResult,
}));

// 025 S014: reading feed status is store-manager work now.
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: mocks.requireAdmin,
  guardStaffError: mocks.guardError,
}));

vi.mock("@/lib/store-feed.server", () => ({
  loadFeedItems: mocks.loadFeedItems,
}));

const routeTree = readFileSync(join(process.cwd(), "src/routeTree.gen.ts"), "utf8");

async function runTool(): Promise<Record<string, string>> {
  const mod: any = await import("@/lib/mcp/tools/admin-get-channel-feed-status");
  const tool = mod.default;
  const result: any = await tool.handler({}, { isAuthenticated: () => true } as any);
  return result.payload.production as Record<string, string>;
}

describe("admin_get_channel_feed_status advertises URLs that resolve", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.requireAdmin.mockClear();
    mocks.loadFeedItems.mockReset().mockResolvedValue({items:[{id:"a"}],skipped:[],error:null});
  });

  it("returns the store-feed paths that the storefront serves, not the 404 /api/public/feeds paths", async () => {
    const production = await runTool();

    expect(Object.values(production)).toHaveLength(3);
    for (const url of Object.values(production)) {
      expect(url).not.toMatch(/\/api\/public\/feeds\//);
      expect(url).toMatch(/\/api\/public\/store-feed\/(google\.xml|meta\.csv|tiktok\.csv)$/);
    }
  });

  it("returns typed bounded counts and no raw unknown reason or prototype keys",async()=>{
    mocks.loadFeedItems.mockResolvedValue({items:[{id:"a"}],skipped:[{reason:"no image"},{reason:"non-shippable product_kind (power_up) excluded from merchant feed"},{reason:"__proto__"},{reason:"PRIVATE_FEED_DATA"}],error:null});
    const tool=(await import("@/lib/mcp/tools/admin-get-channel-feed-status")).default;
    const result=await tool.handler({},{} as any) as any;
    expect(tool.outputSchema?.feed_status.safeParse(result.payload).success).toBe(true);
    expect(result.payload).toMatchObject({counts:{included:1,skipped:4},counts_complete:false,provider_verified:false,skipped_reasons:{"no image":1,"non-shippable product_kind (power_up) excluded from merchant feed":1,unknown:2}});
    expect(JSON.stringify(result)).not.toContain("PRIVATE_FEED_DATA");
    expect(JSON.stringify(result)).not.toContain("__proto__");
  });
  it("fails closed on malformed source arrays",async()=>{
    mocks.loadFeedItems.mockResolvedValue({items:"abc",skipped:[],error:null} as any);
    const tool=(await import("@/lib/mcp/tools/admin-get-channel-feed-status")).default;
    expect((await tool.handler({},{} as any) as any).code).toBe("feed_failed");
    mocks.loadFeedItems.mockResolvedValue({items:[],skipped:"bad",error:null} as any);
    expect((await tool.handler({},{} as any) as any).code).toBe("feed_failed");
  });
  it("every advertised path is a registered route (negative control: the 404 path is not)", async () => {
    const production = await runTool();

    for (const url of Object.values(production)) {
      const path = new URL(url).pathname;
      expect(routeTree).toContain(`'${path}'`);
    }
    expect(routeTree).not.toContain("'/api/public/feeds/google.xml'");
  });
});
