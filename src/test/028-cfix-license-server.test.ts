import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GUEST = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OWNER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const h = vi.hoisted(() => ({ auth: null as string | null, rpc: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data: any) => data;
    const builder: any = { middleware: () => builder, inputValidator: (fn: typeof validate) => { validate = fn; return builder; },
      handler: (fn: any) => (args: any) => fn({ ...args, data: validate(args.data) }) };
    return builder;
  },
  createMiddleware: () => ({ server: () => ({}) }),
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => ({ headers: { get: () => h.auth ? "Bearer test-token" : "" } }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: h.auth } } }) } }) }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc } }));
import { listOrderLicenseItems, revealOrderLicenseCode } from "@/lib/orders.functions";

const list = (data: Record<string, unknown>) => (listOrderLicenseItems as any)({ data });
const reveal = (data: Record<string, unknown>) => (revealOrderLicenseCode as any)({ data });

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "unit-test-public-key");
  h.auth = null;
  h.rpc.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("R028-33 license server boundaries", () => {
  it("lists only the minimal metadata using the guest token and service RPC", async () => {
    h.rpc.mockResolvedValue({ data: { ok:true, items:[{ entitlement_id:ENT, title:"Fixture", status:"active" }] }, error:null });
    expect(await list({ order_id:ORDER, guest_token:GUEST })).toEqual({ items:[{ entitlement_id:ENT, title:"Fixture", status:"active" }] });
    expect(h.rpc).toHaveBeenCalledWith("list_order_license_items", { p_order_id:ORDER, p_caller_user_id:null, p_guest_token:GUEST });
  });

  it("passes only a verified caller, never a caller-supplied identity", async () => {
    h.auth = OWNER;
    h.rpc.mockResolvedValue({ data:{ ok:true, items:[] }, error:null });
    expect(await list({ order_id:ORDER })).toEqual({ items:[] });
    expect(h.rpc).toHaveBeenCalledWith("list_order_license_items", { p_order_id:ORDER, p_caller_user_id:OWNER, p_guest_token:null });
    expect(() => list({ order_id:ORDER, user_id:OWNER })).toThrow();
  });

  it("distinguishes forbidden, transport failure, malformed metadata and empty", async () => {
    h.rpc.mockResolvedValueOnce({ data:{ ok:false, code_error:"forbidden" }, error:null });
    await expect(list({ order_id:ORDER, guest_token:GUEST })).rejects.toThrow(/forbidden/i);
    h.rpc.mockResolvedValueOnce({ data:null, error:{ message:"read failed" } });
    await expect(list({ order_id:ORDER, guest_token:GUEST })).rejects.toThrow(/unavailable/i);
    h.rpc.mockResolvedValueOnce({ data:{ ok:true, items:[{ entitlement_id:ENT, title:"Fixture", status:"active", email_hash:"private" }] }, error:null });
    await expect(list({ order_id:ORDER, guest_token:GUEST })).rejects.toThrow(/unavailable/i);
    h.rpc.mockResolvedValueOnce({ data:{ ok:true, items:[] }, error:null });
    expect(await list({ order_id:ORDER, guest_token:GUEST })).toEqual({ items:[] });
  });

  it("preserves every real code and quantity from the reviewed RPC", async () => {
    h.rpc.mockResolvedValue({ data:{ ok:true, status:"active", license_code:"CODE-A", license_codes:["CODE-A","CODE-B"],
      required_count:2, allocated_count:2 }, error:null });
    expect(await reveal({ entitlement_id:ENT, guest_token:GUEST })).toEqual({
      status:"active", license_code:"CODE-A", license_codes:["CODE-A","CODE-B"], required_count:2, allocated_count:2,
    });
  });

  it("rejects incomplete or inconsistent multi-unit replies instead of hiding codes", async () => {
    h.rpc.mockResolvedValueOnce({ data:{ ok:true, status:"active", license_code:"CODE-A", license_codes:["CODE-A"],
      required_count:2, allocated_count:2 }, error:null });
    await expect(reveal({ entitlement_id:ENT, guest_token:GUEST })).rejects.toThrow(/unavailable/i);
    h.rpc.mockResolvedValueOnce({ data:{ ok:true, status:"active", license_code:"CODE-A" }, error:null });
    await expect(reveal({ entitlement_id:ENT, guest_token:GUEST })).rejects.toThrow(/unavailable/i);
  });

  it("returns an honest awaiting state with no plaintext", async () => {
    h.rpc.mockResolvedValue({ data:{ ok:true, status:"awaiting_code", license_code:null, license_codes:[],
      required_count:2, allocated_count:1 }, error:null });
    expect(await reveal({ entitlement_id:ENT, guest_token:GUEST })).toEqual({
      status:"awaiting_code", license_code:null, license_codes:[], required_count:2, allocated_count:1,
    });
  });

  it("rejects awaiting replies when the allocated count already satisfies quantity", async () => {
    h.rpc.mockResolvedValue({ data:{ ok:true, status:"awaiting_code", license_code:null, license_codes:[],
      required_count:2, allocated_count:2 }, error:null });
    await expect(reveal({ entitlement_id:ENT, guest_token:GUEST })).rejects.toThrow(/unavailable/i);
  });
});
