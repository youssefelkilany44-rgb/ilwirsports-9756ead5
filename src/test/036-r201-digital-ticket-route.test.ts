// @vitest-environment node
/** R201: private download ticket route and server-only byte delivery. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  download: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: h.rpc,
    storage: {
      from: () => ({ download: h.download }),
    },
  },
}));
vi.mock("@/lib/store/digital-delivery.server", () => ({
  DIGITAL_BUCKET: "store-digital",
  DOWNLOAD_PROXY_MAX_BYTES: 64 * 1024 * 1024,
}));

import { Route } from "@/routes/api.store.ticket.$ticketId";
import { safeAttachmentFilename } from "@/lib/store/digital-download-proxy.server";

const TICKET = "33333333-3333-4333-8333-333333333333";
const handler = (Route.options as any).server.handlers.GET;

function request(ticket = TICKET, purpose?: string) {
  return handler({
    params: { ticketId: ticket },
    request: new Request("https://ilwirsports.app/api/store/ticket/" + ticket, {
      headers: purpose ? { "Sec-Purpose": purpose } : undefined,
    }),
  }) as Promise<Response>;
}
const GRANT = {
  allowed: true, filename: "Sport Guide.pdf",
  storage_path: "digital/private/a.pdf", mime: "application/pdf", bytes: 15, version: 1,
};

beforeEach(() => {
  h.rpc.mockReset().mockResolvedValue({ data: GRANT, error: null });
  h.download.mockReset().mockResolvedValue({
    data: new Blob(["sample-pdf-body"], { type: "application/pdf" }), error: null,
  });
});

describe("R201 app-domain bearer ticket redemption", () => {
  it("serves binary PDF with no-store attachment headers; no signed storage URL or redirect", async () => {
    const res = await request();
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(res.headers.get("content-disposition")).toContain("Sport%20Guide.pdf");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await res.text()).toBe("sample-pdf-body");
    expect(h.rpc).toHaveBeenCalledTimes(2);
    expect(h.rpc).toHaveBeenNthCalledWith(1,"authorize_store_download_ticket_v2",{p_ticket:TICKET,p_commit_id:null,p_prepared:null});
    expect(h.rpc).toHaveBeenNthCalledWith(2,"authorize_store_download_ticket_v2",{p_ticket:TICKET,p_commit_id:expect.any(String),p_prepared:GRANT});
    expect(h.download).toHaveBeenCalledWith("digital/private/a.pdf");
  });

  it("rejects guessed or malformed tickets before a database call", async () => {
    const res = await request("bad-ticket");
    expect(res.status).toBe(404);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.download).not.toHaveBeenCalled();
  });

  it("does not consume tickets on speculative browser prefetch", async () => {
    expect((await request(TICKET, "prefetch")).status).toBe(425);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.download).not.toHaveBeenCalled();
  });

  it("a revoked entitlement never reaches storage, returns 410", async () => {
    h.rpc.mockResolvedValueOnce({
      data: { allowed: false, reason: "revoked" }, error: null,
    });
    const res = await request();
    expect(res.status).toBe(410);
    expect(await res.json()).toMatchObject({ error: "revoked" });
    expect(h.download).not.toHaveBeenCalled();
  });

  it("reused/expired or changed-asset tickets fail closed as 404", async () => {
    for (const reason of ["not_found", "asset_changed", "expired"]) {
      h.rpc.mockResolvedValueOnce({ data: { allowed: false, reason }, error: null });
      const res = await request();
      expect(res.status).toBe(404);
      expect(h.download).not.toHaveBeenCalled();
    }
  });

  it("SQL RPC failure does not disclose path, fetch storage or reveal credentials", async () => {
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: "db error" } });
    const res = await request();
    expect(res.status).toBe(503);
    expect(h.download).not.toHaveBeenCalled();
    expect(JSON.stringify(await res.json())).not.toContain("db error");
  });

  it("rejects a mismatched or missing private asset after claim", async () => {
    h.download.mockResolvedValueOnce({ data: new Blob(["short"]), error: null });
    expect((await request()).status).toBe(404);
    h.download.mockResolvedValueOnce({ data: null, error: { message: "not found" } });
    expect((await request()).status).toBe(404);
  });

  it("blocks unsafe MIME and header injection, while safely attaching content", async () => {
    const safe = safeAttachmentFilename('bad\r\n"filename=evil.html/../a.pdf');
    expect(safe).not.toMatch(/[\r\n"/\\]/);
    h.rpc.mockResolvedValue({
      data: { ...GRANT, filename: "evil.html", mime: "text/html" },
      error: null,
    });
    const res = await request();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expect(res.headers.get("content-security-policy")).toBe("sandbox");
    expect(res.headers.get("content-disposition")).toContain("attachment");
  });

  it("rejects oversized or unknown-size asset grants before storage download", async () => {
    for (const bytes of [0, 64 * 1024 * 1024 + 1, NaN]) {
      h.rpc.mockResolvedValueOnce({
        data: { ...GRANT, bytes }, error: null,
      });
      const res = await request();
      expect(res.status).toBe(404);
    }
    expect(h.download).not.toHaveBeenCalled();
  });
});

describe("R122 prepare then commit private bytes",()=>{
  it("does not finalize on a missing or short blob",async()=>{
    h.download.mockResolvedValueOnce({data:null,error:{message:"missing"}});
    expect((await request()).status).toBe(404);
    h.download.mockResolvedValueOnce({data:new Blob(["short"]),error:null});
    expect((await request()).status).toBe(404);
    expect(h.rpc).toHaveBeenCalledTimes(2);
    for(const [,args] of h.rpc.mock.calls) expect(args.p_commit_id).toBeNull();
  });
  it("does not finalize on storage exception",async()=>{
    h.download.mockRejectedValueOnce(new Error("storage unavailable"));
    expect((await request()).status).toBe(503);
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });
  it("does not return bytes if the final limit or entitlement check fails",async()=>{
    h.rpc.mockResolvedValueOnce({data:GRANT,error:null}).mockResolvedValueOnce({data:{allowed:false,reason:"limit_reached"},error:null});
    expect((await request()).status).toBe(429);
    expect(h.download).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });
  it("uses the same commit nonce for lost RPC response",async()=>{
    h.rpc.mockResolvedValueOnce({data:GRANT,error:null}).mockRejectedValueOnce(new Error("transport interrupted")).mockResolvedValueOnce({data:GRANT,error:null});
    expect((await request()).status).toBe(200);
    expect(h.rpc).toHaveBeenCalledTimes(3);
    expect(h.rpc.mock.calls[1][1]).toEqual(h.rpc.mock.calls[2][1]);
    expect(h.download).toHaveBeenCalledTimes(1);
  });
  it("legacy fallback is allowed only for an explicit legacy ticket",async()=>{
    h.rpc.mockResolvedValueOnce({data:{allowed:false,reason:"legacy_ticket"},error:null});
    expect((await request()).status).toBe(200);
    expect(h.rpc).toHaveBeenNthCalledWith(2,"redeem_store_download_ticket",{p_ticket:TICKET});
  });
});
