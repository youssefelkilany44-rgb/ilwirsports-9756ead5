// Behaviour proof for the publish field-patch allow-list. store_publish_product_with_confirmation may apply one
// explicit field_patch draft at confirm time, and only fields in ALLOWED_PATCH_FIELDS may be applied. The copy of the
// refusal text changed in T160 (be2060ca3), so this file pins the rule by calling the handler, not by source text.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import publishTool from "@/lib/mcp/tools/store-publish-product-with-confirmation";
import {fingerprintConfirmState,issueConfirmToken} from "@/lib/mcp/tools/_confirm-token";

const h = vi.hoisted(() => ({
  draft: null as null | { id: string; product_id: string; snapshot: unknown },
  previewMutation: vi.fn(),
  confirmMutation: vi.fn(),
  publishProduct: vi.fn(),
  actorId:"staff-1",
  usedNonces:new Set<string>(),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: vi.fn(async () => ({ ok: true, userId: h.actorId, role: "store_manager" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  jsonResult: (value: unknown, key: string) => {
    const schemas = publishTool.outputSchema;
    if (!schemas || !(key in schemas)) throw new Error("Undeclared structured output " + key);
    const schema = schemas[key as keyof typeof schemas];
    schema.parse(value);
    return { structuredContent: value };
  },
  supabaseServiceRole: () => ({
    from: (table: string) => {
      if(table==="mcp_confirm_token_uses")return {insert:async(row:{nonce:string})=>{
        if(h.usedNonces.has(row.nonce))return {data:null,error:{code:"23505"}};
        h.usedNonces.add(row.nonce);return {data:null,error:null};
      }};
      if (table === "product_ai_drafts") {
        const q: Record<string, unknown> = {};
        for (const m of ["select", "eq", "order", "limit"]) q[m] = vi.fn(() => q);
        q.maybeSingle = vi.fn(async () => ({ data: h.draft, error: null }));
        q.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: h.draft ? [h.draft] : [], error: null }).then(resolve);
        return q;
      }
      // A field patch never reads or mutates publication state.
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) q[m] = vi.fn(() => q);
      q.maybeSingle = vi.fn(async () => ({ data: { id: "p1", title: "Jersey" }, error: null }));
      return q;
    },
  }),
}));
vi.mock("@/lib/store/product-authority.server", () => ({
  previewMutation: h.previewMutation,
  confirmMutation: h.confirmMutation,
  publishProduct: h.publishProduct,
  PublishNotReadyError: class PublishNotReadyError extends Error {
    reasons: string[] = [];
  },
}));

const PRODUCT = "00000000-0000-4000-8000-000000000001";
const DRAFT_ID = "00000000-0000-4000-8000-0000000000d1";
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

const run = (args: Record<string, unknown>) =>
  (publishTool as unknown as { handler: (a: unknown, c: unknown) => Promise<any> }).handler(
    { product_id: PRODUCT, apply_draft_id: DRAFT_ID, ...args },
    ctx,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","field-patch-test-only-signing-key");
  h.actorId="staff-1";h.usedNonces.clear();h.draft=null;
  h.previewMutation.mockResolvedValue({mode:"preview",diffHash:"a".repeat(64),diff:{title:{before:"Old",after:"New"}}});
  h.confirmMutation.mockResolvedValue({mode:"applied",changed:true,audit_id:"55555555-5555-4555-8555-000000000001"});
  h.publishProduct.mockResolvedValue({ id: PRODUCT });
});
afterEach(()=>vi.unstubAllEnvs());

async function previewToken(){
 const response=await run({});
 expect(response.structuredContent.published).toBe(false);
 expect(typeof response.structuredContent.confirm_token).toBe("string");
 return response.structuredContent.confirm_token as string;
}

describe("publish applies only allow-listed field patches (behaviour)", () => {
  it("refuses a field_patch that carries a non-patchable field, before any write", async () => {
    h.draft = { id: DRAFT_ID, product_id: PRODUCT, snapshot: { kind: "field_patch", patch: { title: "New", owner_id: "x" } } };

    const r = await run({confirm_token:"not-a-token"});

    expect(r.isError).toBe(true);
    expect(r.structuredContent.error.code).toBe("unknown_field");
    expect(h.confirmMutation).not.toHaveBeenCalled();
    expect(h.publishProduct).not.toHaveBeenCalled();
  });

  it("applies a confirmed allow-listed field_patch without publishing (control)", async () => {
    h.draft = { id: DRAFT_ID, product_id: PRODUCT, snapshot: { kind: "field_patch", patch: { title: "New" } } };

    const token=await previewToken();
    expect(h.usedNonces.size).toBe(0);
    const r = await run({confirm_token:token});

    expect(r.isError).toBeUndefined();
    expect(h.confirmMutation).toHaveBeenCalledWith({productId:PRODUCT,tool:"store_update_product_draft",patch:{title:"New"},diffHash:"a".repeat(64)},expect.anything());
    expect(h.publishProduct).not.toHaveBeenCalled();
    expect(r.structuredContent).toMatchObject({field_patch_applied:true,published:false});
    expect(h.usedNonces.size).toBe(1);
  });
});

it("does not write at field patch preview and refuses direct visibility edits",async()=>{
 h.draft={id:DRAFT_ID,product_id:PRODUCT,snapshot:{kind:"field_patch",patch:{title:"New"}}};
 const preview=await run({confirm_token:undefined});
 expect(preview.structuredContent).toMatchObject({published:false,confirm_token:expect.any(String)});
 expect(h.confirmMutation).not.toHaveBeenCalled();
 expect(h.usedNonces.size).toBe(0);
 h.draft={id:DRAFT_ID,product_id:PRODUCT,snapshot:{kind:"field_patch",patch:{is_active:true}}};
 expect((await run({})).structuredContent.error.code).toBe("unknown_field");
 expect(h.confirmMutation).not.toHaveBeenCalled();
});

it("rejects a publication-tool token even if its fingerprint matches the field patch",async()=>{
 h.draft={id:DRAFT_ID,product_id:PRODUCT,snapshot:{kind:"field_patch",patch:{title:"New"}}};
 const token=issueConfirmToken({actorId:h.actorId,tool:"store_publish_product_with_confirmation",target:PRODUCT,
   fingerprint:fingerprintConfirmState({intent:"apply_field_patch_only",draft_id:DRAFT_ID,diff_hash:"a".repeat(64)})});
 const result=await run({confirm_token:token});
 expect(result.structuredContent.error.code).toBe("confirm_token_invalid");
 expect(h.usedNonces.size).toBe(0);
 expect(h.confirmMutation).not.toHaveBeenCalled();
 expect(h.publishProduct).not.toHaveBeenCalled();
});

it("binds field patch approval to its actor and the current diff",async()=>{
 h.draft={id:DRAFT_ID,product_id:PRODUCT,snapshot:{kind:"field_patch",patch:{title:"New"}}};
 const token=await previewToken();
 h.actorId="staff-2";
 expect((await run({confirm_token:token})).structuredContent.error.code).toBe("confirm_token_invalid");
 h.actorId="staff-1";
 h.previewMutation.mockResolvedValueOnce({mode:"preview",diffHash:"b".repeat(64),diff:{title:{before:"Edited",after:"New"}}});
 expect((await run({confirm_token:token})).structuredContent.error.code).toBe("confirm_token_stale");
 expect(h.usedNonces.size).toBe(0);
 expect(h.confirmMutation).not.toHaveBeenCalled();
 expect(h.publishProduct).not.toHaveBeenCalled();
});
