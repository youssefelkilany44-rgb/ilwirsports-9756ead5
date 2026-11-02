import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  product: null as Record<string, unknown> | null,
  projections: [] as string[],
  fingerprintStates: [] as Array<Record<string, unknown>>,
  issuedFingerprints: [] as string[],
  redeemedFingerprints: [] as string[],
  tokens: new Map<string, string>(),
  nextToken: 0,
}));

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: async () => ({ ok: true, userId: "staff-user" }),
  guardStaffError: (error: unknown) => error,
  STORE_ROLES: ["admin", "store_manager"],
}));
vi.mock("@/lib/mcp/tools/_admin", () => {
  const queryFor = (table: string) => {
    const query: any = {
      select: (projection: string) => {
        if (table === "products") h.projections.push(projection);
        return query;
      },
      eq: () => query,
      order: () => query,
      limit: () => query,
      maybeSingle: async () => ({ data: table === "products" ? h.product : null, error: null }),
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve, reject),
    };
    return query;
  };
  return {
    errorResult: (message: string, code: string) => ({
      isError: true,
      structuredContent: { error: { message, code } },
    }),
    jsonResult: (payload: unknown, type: string) => ({
      isError: false,
      structuredContent: payload,
      resultType: type,
    }),
    supabaseServiceRole: () => ({ from: (table: string) => queryFor(table) }),
  };
});
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (state: Record<string, unknown>) => {
    h.fingerprintStates.push(state);
    return JSON.stringify(state);
  },
  issueConfirmToken: ({ fingerprint }: { fingerprint: string }) => {
    const token = `preview-${++h.nextToken}`;
    h.issuedFingerprints.push(fingerprint);
    h.tokens.set(token, fingerprint);
    return token;
  },
  redeemConfirmTokens: async (
    _sb: unknown,
    args: { entries: Array<{ token: string; fingerprint: string }> },
  ) => {
    const entry = args.entries[0];
    h.redeemedFingerprints.push(entry.fingerprint);
    return h.tokens.get(entry.token) === entry.fingerprint
      ? { ok: true }
      : { ok: false, code: "confirm_token_stale" };
  },
}));

import publishProductTool from "@/lib/mcp/tools/store-publish-product-with-confirmation";

const PRODUCT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function product(digitalType: string, assets: Array<Record<string, unknown>>) {
  return {
    id: PRODUCT_ID,
    title: "Training Access",
    slug: "training-access",
    description: "Private access for one training resource after a successful order.",
    price_cents: 1500,
    currency: "MYR",
    billing_model: "one_time",
    product_kind: "digital_download",
    external_url: null,
    is_active: false,
    status: "draft",
    archived_at: null,
    draft_of: null,
    metadata: { digital_type: digitalType, private_memo: "M5-private-value" },
    product_images: [{ url: "https://cdn.example.com/license.webp", alt: "Training access card" }],
    product_variants: [],
    product_digital_assets: assets,
  };
}

beforeEach(() => {
  h.product = product("license_code", []);
  h.projections.length = 0;
  h.fingerprintStates.length = 0;
  h.issuedFingerprints.length = 0;
  h.redeemedFingerprints.length = 0;
  h.tokens.clear();
  h.nextToken = 0;
});

describe("R028 license-code MCP publish readiness", () => {
  it("previews a license-only product without missing_asset and does not expose private metadata", async () => {
    const result: any = await (publishProductTool as any).handler({ product_id: PRODUCT_ID }, {});

    expect(result.structuredContent).toMatchObject({
      product_id: PRODUCT_ID,
      publishable: true,
      reasons: [],
      confirm_token: "preview-1",
    });
    expect(h.projections[0]).toContain("metadata");
    expect(h.fingerprintStates[0]).toMatchObject({ digital_type: "license_code" });
    expect(h.fingerprintStates[0]).not.toHaveProperty("private_memo");
    expect(JSON.stringify(result)).not.toContain("private_memo");
    expect(JSON.stringify(result)).not.toContain("M5-private-value");
  });

  it("still requires an attached asset for a file-download product", async () => {
    h.product = product("pdf", []);

    const result: any = await (publishProductTool as any).handler({ product_id: PRODUCT_ID }, {});

    expect(result.structuredContent).toMatchObject({ publishable: false, reasons: ["missing_asset"] });
    expect(result.structuredContent).not.toHaveProperty("confirm_token");
    expect(h.issuedFingerprints).toHaveLength(0);
  });

  it("trims but preserves subtype case in the fingerprint and stales case-only changes", async () => {
    h.product = product(" PDF ", [{ storage_path: "current", is_current: true }]);
    const preview: any = await (publishProductTool as any).handler({ product_id: PRODUCT_ID }, {});
    expect(preview.structuredContent.confirm_token).toBe("preview-1");
    expect(h.fingerprintStates[0]).toMatchObject({ digital_type: "PDF" });

    h.product = product("PDF", [{ storage_path: "current", is_current: true }]);
    await (publishProductTool as any).handler({ product_id: PRODUCT_ID }, {});
    expect(h.issuedFingerprints[1]).toBe(h.issuedFingerprints[0]);

    h.product = product("pdf", [{ storage_path: "current", is_current: true }]);
    const confirm: any = await (publishProductTool as any).handler(
      { product_id: PRODUCT_ID, confirm_token: "preview-1" },
      {},
    );

    expect(confirm.structuredContent.error.code).toBe("confirm_token_stale");
    expect(h.redeemedFingerprints[0]).not.toBe(h.issuedFingerprints[0]);
  });
});
