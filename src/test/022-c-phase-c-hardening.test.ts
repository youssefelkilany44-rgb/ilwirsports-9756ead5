/**
 * 022 Phase C W2b — focused tests for the remaining review fixes:
 *  - M7  review / article-comment moderation: reason, contact masking, host_id for admins only
 *  - m3  admin_sessions: list module import, fallback limited to public sessions for non-admins
 *  - m5  seo / adsense fetch body cap
 *  - m6  telemetry args_hash is an HMAC under the server key, never throws
 *  - m10 live price change needs reason + confirm_token; other live edits unaffected
 *  - m11 baseline copied into the MCP data folder and no specs/ import left
 *  - m12 instruction text does not overclaim
 *  - m13 safe store error returns code + message only
 */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  role: "admin" as string,
  rpcRoles: [] as string[],
  inserts: [] as Array<{ table: string; row: Record<string, unknown> }>,
  product: null as Record<string, unknown> | null,
  reviews: [] as Array<Record<string, unknown>>,
  sessionsQueries: [] as Array<Array<[string, unknown]>>,
  sessionsRows: [] as Array<Record<string, unknown>>,
  updateCalls: [] as Array<Record<string, unknown>>,
  listStaffSessions: undefined as unknown,
  usedNonces: new Set<string>(),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1", role: state.role })),
  guardStaffError: (g: any) => ({ isError: true, error: g }),
  STAFF_ROLES: ["admin", "super_admin", "moderator", "store_manager", "tournament_manager"],
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));

vi.mock("@/lib/mcp/tools/_admin", () => {
  const chainFor = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    const chain: any = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        if (table === "sessions") state.sessionsQueries.push([...filters]);
        return chain;
      },
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => {
        if (table === "products") return { data: state.product, error: null };
        return { data: null, error: null };
      },
      then: (resolve: any) => {
        const data =
          table === "session_reviews"
            ? state.reviews
            : table === "sessions"
              ? state.sessionsRows
              : [];
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return chain;
  };
  return {
    supabaseServiceRole: () => ({
      from: (table: string) => {
        const chain = chainFor(table);
        if (table === "store_audit_log") {
          return {
            insert: async (row: Record<string, unknown>) => {
              state.inserts.push({ table, row });
              return { error: null };
            },
          };
        }
        if (table === "mcp_confirm_token_uses") {
          // M3: the price-change token is spent once; nonces are random per issue, so no reset is needed.
          return {
            insert: async (row: { nonce: string }) => {
              if (state.usedNonces.has(row.nonce)) return { error: { code: "23505", message: "duplicate key" } };
              state.usedNonces.add(row.nonce);
              return { error: null };
            },
          };
        }
        if (table === "products") {
          return {
            ...chain,
            update: (patch: Record<string, unknown>) => {
              state.updateCalls.push(patch);
              return chain;
            },
          };
        }
        return chain;
      },
    }),
    supabaseForUser: () => ({
      rpc: async (fn: string, args: { _role?: string; _review_id?: string }) => {
        if (fn === "has_role") return { data: state.rpcRoles.includes(String(args._role)), error: null };
        return { data: true, error: null };
      },
      from: (table: string) => chainFor(table),
    }),
    errorResult: (message: string, code = "tool_error") => ({
      isError: true,
      content: [{ type: "text", text: `[${code}] ${message}` }],
      structuredContent: { error: { code, message } },
    }),
    jsonResult: (payload: unknown, key?: string) => ({
      content: [{ type: "text", text: JSON.stringify(payload) }],
      structuredContent: key ? { [key]: payload } : payload,
    }),
  };
});

vi.mock("@/lib/store/product-authority.server", () => ({
  updateProductDraft: vi.fn(async (input: Record<string, unknown>) => ({ id: input.id, title: input.title ?? "T", price_cents: input.price_cents ?? 5000 })),
}));

const reviewsTool = (await import("@/lib/mcp/tools/admin-reviews-moderate")).default as any;
const { maskContactInText } = await import("@/lib/mcp/tools/admin-reviews-moderate");
const articleCommentsTool = (await import("@/lib/mcp/tools/admin-article-comments-moderate")).default as any;
const liveTool = (await import("@/lib/mcp/tools/store-update-live-product")).default as any;
const { issueConfirmToken } = await import("@/lib/mcp/tools/_confirm-token");
const { readCappedText, MAX_BODY_BYTES } = await import("@/lib/mcp/tools/seo-route-audit");
const { safeStoreToolError } = await import("@/lib/mcp/tools/_safe-store-error");

const ctx = { isAuthenticated: () => true, getUserId: () => "staff-1", getToken: () => "t" } as any;
const SERVICE_KEY = "test-service-role-key";

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_KEY);
  state.role = "admin";
  state.rpcRoles = [];
  state.inserts = [];
  state.reviews = [];
  state.sessionsQueries = [];
  state.sessionsRows = [];
  state.updateCalls = [];
  state.product = null;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("M7: review moderation list", () => {
  const sampleReview = {
    id: "r1",
    session_id: "s1",
    host_id: "host-secret-id",
    stars: 5,
    review_text: "Great run, mail me at tariq.ibrahim@example.com or call +60 12-345 6789 after.",
    status: "visible",
  };

  it("refuses a list call without a reason of at least 8 characters", async () => {
    const res: any = await reviewsTool.handler({ action: "list", reason: "short", limit: 10 }, ctx);
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("reason_required");
  });

  it("masks email and phone inside review_text", async () => {
    state.reviews = [{ ...sampleReview }];
    const res: any = await reviewsTool.handler(
      { action: "list", reason: "Review queue check for Friday", limit: 10 },
      ctx,
    );
    const text: string = res.content[0].text;
    expect(text).not.toContain("tariq.ibrahim@example.com");
    expect(text).not.toContain("6789");
    expect(res.structuredContent.reviews[0].review_text).toContain("@example.com");
  });

  it("returns host_id to an admin", async () => {
    state.role = "admin";
    state.reviews = [{ ...sampleReview }];
    const res: any = await reviewsTool.handler({ action: "list", reason: "Admin review audit", limit: 10 }, ctx);
    expect(res.structuredContent.reviews[0].host_id).toBe("host-secret-id");
  });

  it("does not return host_id to a non-admin staff member", async () => {
    state.role = "moderator";
    state.reviews = [{ ...sampleReview }];
    const res: any = await reviewsTool.handler({ action: "list", reason: "Moderator review queue", limit: 10 }, ctx);
    expect(res.structuredContent.reviews[0]).not.toHaveProperty("host_id");
    expect(res.structuredContent.reviews[0].id).toBe("r1");
  });

  it("negative control: plain review text without contact details is unchanged", () => {
    expect(maskContactInText("Felt like a proper 5v5, good pace.")).toBe("Felt like a proper 5v5, good pace.");
  });
});

describe("M7: article comment moderation reason", () => {
  it("refuses a short reason after trimming", async () => {
    const res: any = await articleCommentsTool.handler(
      { action: "hide", comment_id: "11111111-1111-4111-8111-111111111111", reason: "   spam   " },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("reason_required");
  });
});

describe("m3: admin_sessions fallback", () => {
  it("non-admin staff see only public sessions in the fallback reader", async () => {
    vi.resetModules();
    vi.doMock("@/lib/admin-sessions-list.functions", () => ({ listStaffSessions: undefined }));
    state.role = "moderator";
    state.sessionsRows = [{ id: "s1", title: "Open Futsal", host_id: "h", status: "published", visibility: "public" }];
    const tool = (await import("@/lib/mcp/tools/admin-sessions")).default as any;
    await tool.handler({ reason: "Moderator session scan", limit: 10 }, ctx);
    expect(state.sessionsQueries.at(-1)).toContainEqual(["visibility", "public"]);
  });

  it("negative control: an admin fallback read is not limited to public sessions", async () => {
    vi.resetModules();
    vi.doMock("@/lib/admin-sessions-list.functions", () => ({ listStaffSessions: undefined }));
    state.role = "admin";
    state.sessionsRows = [{ id: "s2", title: "Private Club Night", host_id: "h", status: "published", visibility: "private" }];
    const tool = (await import("@/lib/mcp/tools/admin-sessions")).default as any;
    const res: any = await tool.handler({ reason: "Admin session scan", limit: 10 }, ctx);
    expect(state.sessionsQueries.some((q) => q.some(([col]) => col === "visibility"))).toBe(false);
    expect(state.sessionsRows).toHaveLength(1);
    expect(res.structuredContent.sessions).toHaveLength(1);
  });

  it("imports the list function from admin-sessions-list.functions, not staff-surfaces", () => {
    const src = readFileSync("src/lib/mcp/tools/admin-sessions.ts", "utf8");
    expect(src).toContain('from "@/lib/admin-sessions-list.functions"');
    expect(src).not.toContain("staff-surfaces.functions");
  });
});

describe("m5: capped body reads", () => {
  it("stops reading at the 1.5 MB cap", async () => {
    const chunk = new Uint8Array(1_000_000).fill(97);
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(chunk);
      },
    });
    const text = await readCappedText(new Response(stream));
    expect(MAX_BODY_BYTES).toBe(1_500_000);
    expect(text.length).toBeLessThanOrEqual(MAX_BODY_BYTES);
    expect(text.length).toBeGreaterThan(0);
  });

  it("negative control: a small body is read whole", async () => {
    expect(await readCappedText(new Response("<html>ok</html>"))).toBe("<html>ok</html>");
  });

  it("the seo and adsense fetches carry the 8 s timeout", () => {
    for (const file of ["seo-route-audit", "site-adsense-readiness"]) {
      const src = readFileSync(`src/lib/mcp/tools/${file}.ts`, "utf8");
      expect(src).toContain("AbortSignal.timeout(FETCH_TIMEOUT_MS)");
      expect(src).toContain("readCappedText(");
    }
    expect(readFileSync("src/lib/mcp/tools/seo-route-audit.ts", "utf8")).toContain("FETCH_TIMEOUT_MS = 8000");
    expect(readFileSync("src/lib/mcp/tools/site-adsense-readiness.ts", "utf8")).toContain(".limit(ARTICLE_QUERY_LIMIT)");
  });
});

describe("m6: telemetry args_hash is an HMAC under the server key", () => {
  it("writes an HMAC-SHA256 of the canonical args and never a plain SHA-256", async () => {
    vi.resetModules();
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    const inserted: Array<Record<string, unknown>> = [];
    vi.doMock("@supabase/supabase-js", () => ({
      createClient: () => ({
        from: () => ({
          insert: async (row: Record<string, unknown>) => {
            inserted.push(row);
            return { error: null };
          },
        }),
      }),
    }));
    const { wrapTool } = await import("@/lib/mcp/_telemetry");
    const tool = wrapTool({
      name: "hash_probe_tool",
      handler: async () => ({ content: [{ type: "text", text: "ok" }], structuredContent: { ok: true } }),
    } as any);
    const input = { table: "venues", reason: "Hash probe for telemetry test" };
    await (tool as any).handler(input, { isAuthenticated: () => true, getUserId: () => "hash-user-1" } as any);

    const expected = createHmac("sha256", SERVICE_KEY)
      .update(JSON.stringify({ reason: input.reason, table: input.table }))
      .digest("hex");
    expect(inserted.at(-1)?.args_hash).toBe(expected);
    vi.doUnmock("@supabase/supabase-js");
  });

  it("with no server key, the call still succeeds and no hash is persisted", async () => {
    vi.resetModules();
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const inserted: Array<Record<string, unknown>> = [];
    vi.doMock("@supabase/supabase-js", () => ({
      createClient: () => ({
        from: () => ({
          insert: async (row: Record<string, unknown>) => {
            inserted.push(row);
            return { error: null };
          },
        }),
      }),
    }));
    const { wrapTool } = await import("@/lib/mcp/_telemetry");
    const tool = wrapTool({
      name: "hash_probe_tool_nokey",
      handler: async () => ({ content: [{ type: "text", text: "ok" }], structuredContent: { ok: true } }),
    } as any);
    const res: any = await (tool as any).handler({ reason: "No key telemetry probe" }, {
      isAuthenticated: () => true,
      getUserId: () => "hash-user-2",
    } as any);
    expect(res.isError).toBeFalsy();
    // No service key: the audit row cannot be written at all, and nothing carries a hash.
    expect(inserted).toHaveLength(0);
    vi.doUnmock("@supabase/supabase-js");
  });
});

describe("m10: live price change needs reason and confirm_token", () => {
  const LIVE_PRODUCT = {
    id: "p1",
    slug: "ilwir-compression-tights",
    title: "ILWIR Compression Tights",
    description: "A compression base layer cut for futsal, padel and five-a-side, with flatlock seams.",
    price_cents: 5000,
    compare_at_price_cents: null,
    product_kind: "physical",
    is_active: true,
    metadata: {},
    product_images: [{ url: "https://ilwirsports.app/img/tights.jpg", alt: "tights" }],
    product_variants: [],
  };
  const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    state.product = { ...LIVE_PRODUCT, id: PRODUCT_ID };
  });

  it("refuses a live price change without a reason", async () => {
    const res: any = await liveTool.handler({ product_id: PRODUCT_ID, patch: { price_cents: 4500 } }, ctx);
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("reason_required");
    expect(state.updateCalls).toHaveLength(0);
  });

  it("issues a confirm_token preview, without writing, when the reason is given", async () => {
    const res: any = await liveTool.handler(
      { product_id: PRODUCT_ID, patch: { price_cents: 4500 }, reason: "Owner approved the 10% launch discount" },
      ctx,
    );
    expect(res.structuredContent.live_product_edit.confirmation_required).toBe(true);
    expect(typeof res.structuredContent.live_product_edit.confirm_token).toBe("string");
    expect(state.updateCalls).toHaveLength(0);
  });

  it("applies the price change with the preview token and audits the reason", async () => {
    const preview: any = await liveTool.handler(
      { product_id: PRODUCT_ID, patch: { price_cents: 4500 }, reason: "Owner approved the 10% launch discount" },
      ctx,
    );
    const token = preview.structuredContent.live_product_edit.confirm_token;
    const res: any = await liveTool.handler(
      {
        product_id: PRODUCT_ID,
        patch: { price_cents: 4500 },
        reason: "Owner approved the 10% launch discount",
        confirm_token: token,
      },
      ctx,
    );
    expect(res.isError).toBeFalsy();
    const { updateProductDraft } = await import("@/lib/store/product-authority.server");
    expect(updateProductDraft).toHaveBeenCalledTimes(1);
    expect(state.inserts.at(-1)?.row).toMatchObject({ action: "store.live_price_change" });
  });

  it("refuses a token issued for a different price (stale preview)", async () => {
    const staleToken = issueConfirmToken({
      actorId: "staff-1",
      tool: "store_update_live_product",
      target: PRODUCT_ID,
      fingerprint: "0".repeat(64),
    });
    const res: any = await liveTool.handler(
      {
        product_id: PRODUCT_ID,
        patch: { price_cents: 4500 },
        reason: "Owner approved the 10% launch discount",
        confirm_token: staleToken,
      },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("confirm_token_stale");
    expect(state.updateCalls).toHaveLength(0);
  });

  it("negative control: a title edit on a live product needs no reason or token", async () => {
    const res: any = await liveTool.handler(
      { product_id: PRODUCT_ID, patch: { title: "ILWIR Compression Tights Pro" } },
      ctx,
    );
    expect(res.isError).toBeFalsy();
  });

  it("negative control: a price change on a draft (not live) needs no token", async () => {
    state.product = { ...LIVE_PRODUCT, id: PRODUCT_ID, is_active: false };
    const res: any = await liveTool.handler({ product_id: PRODUCT_ID, patch: { price_cents: 4500 } }, ctx);
    expect(res.isError).toBeFalsy();
  });
});

describe("m11: baseline lives in the MCP data folder", () => {
  it("has a copy of the baseline and admin-errors no longer imports specs/", () => {
    const copy = readFileSync("src/lib/mcp/data/errors-baseline.json", "utf8");
    expect(JSON.parse(copy)).toHaveProperty("errors");
    const src = readFileSync("src/lib/mcp/tools/admin-errors.ts", "utf8");
    expect(src).toContain("../data/errors-baseline.json?raw");
    expect(src).not.toMatch(/import [^;]*specs\//);
  });
});

describe("m12: instruction text does not overclaim", () => {
  it("states preview -> confirm for destructive and money tools, reason where stated", () => {
    const idx = readFileSync("src/lib/mcp/index.ts", "utf8");
    expect(idx).toContain("destructive and money tools use preview -> confirm_token");
    expect(idx).not.toContain("every admin/staff tool requires reason");
  });
});

describe("m13: safe store error returns code and message only", () => {
  it("does not wrap the tool name into the message", () => {
    const res: any = safeStoreToolError("store_list_products", "list products", { code: "42501" });
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.message).not.toContain("store_list_products:");
    expect(res.structuredContent.error.code).toBeTruthy();
    expect(res.content[0].text).not.toContain("store_list_products:");
  });
});
