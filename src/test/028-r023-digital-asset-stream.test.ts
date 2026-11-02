// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { createClient } from "@supabase/supabase-js";
import tool from "@/lib/mcp/tools/store-attach-digital-asset";

const h = vi.hoisted(() => ({
  attach: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
  info: vi.fn(),
  sign: vi.fn(),
  safeUrl: vi.fn(),
  importId: "",
  uploadedSize: 0,
}));
vi.mock("@/lib/store/digital-asset-upload", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/store/digital-asset-upload")>();
  return { ...actual, MAX_DIGITAL_ASSET_BYTES: 520 };
});
vi.mock("@/lib/ssrf-guard.server", () => ({ assertSafeUrl: h.safeUrl }));
vi.mock("@/lib/store/product-authority.server", () => ({ attachDigitalAsset: h.attach }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { code, message } },
  }),
  jsonResult: (value: unknown) => ({ structuredContent: value }),
  supabaseServiceRole: () => ({
    storage: {
      from: () => ({
        upload: h.upload,
        remove: h.remove,
        list: h.list,
        info: h.info,
        createSignedUrl: h.sign,
      }),
    },
  }),
}));

const productId = "00000000-0000-4000-8000-000000000010";
const storagePath = `digital/${productId}/merchant.pdf`;
const ctx = {
  isAuthenticated: () => true,
  getToken: () => "t",
  getUserId: () => "staff-1",
} as unknown as ToolContext;
type Result = {
  isError?: boolean;
  structuredContent?: { error?: { code: string; message: string } };
};
const run = (
  args: Record<string, unknown> = {
    file_url: "https://files.example.test/guide.pdf",
    filename: "guide.pdf",
  },
) => tool.handler({ product_id: productId, ...args } as never, ctx) as Promise<Result>;
const pdf = (length: number) => {
  const bytes = new Uint8Array(length).fill(65);
  bytes.set(new TextEncoder().encode("%PDF-1.7"));
  return bytes;
};
function source(chunks: Uint8Array[], options: { length?: string; failAfter?: number } = {}) {
  let pulls = 0;
  const cancel = vi.fn();
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (options.failAfter === pulls) return controller.error(new Error("source failed"));
        const chunk = chunks[pulls++];
        if (chunk) controller.enqueue(chunk);
        else controller.close();
      },
      cancel,
    },
    { highWaterMark: 0 },
  );
  return {
    response: new Response(stream, {
      headers: options.length ? { "content-length": options.length } : {},
    }),
    pulls: () => pulls,
    cancel,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const mock of [h.attach, h.upload, h.remove, h.list, h.info, h.sign, h.safeUrl])
    mock.mockReset();
  h.importId = "";
  h.uploadedSize = 0;
  h.safeUrl.mockResolvedValue(undefined);
  h.attach.mockResolvedValue({ id: "asset-1", version: 1, audit_failed: false });
  h.remove.mockResolvedValue({ error: null });
  h.info.mockImplementation(async () => ({
    data: { size: h.uploadedSize, userMetadata: { ilwirImportId: h.importId } },
    error: null,
  }));
  h.upload.mockImplementation(
    async (
      _path: string,
      body: ReadableStream<Uint8Array>,
      options: { metadata: { ilwirImportId: string } },
    ) => {
      h.importId = options.metadata.ilwirImportId;
      try {
        const reader = body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          h.uploadedSize += value.byteLength;
        }
        return { data: { path: _path }, error: null };
      } catch {
        return { data: null, error: { message: "upload aborted" } };
      }
    },
  );
  h.list.mockResolvedValue({
    data: [{ name: "merchant.pdf", metadata: { size: 520, mimetype: "application/pdf" } }],
    error: null,
  });
  h.sign.mockResolvedValue({
    data: { signedUrl: "https://storage.example.test/signed" },
    error: null,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("remote digital asset bounded streaming", () => {
  it("starts upload before reading the whole source and attaches only after the complete stream", async () => {
    const upstream = source([pdf(512), new Uint8Array(4), new Uint8Array(4)]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    const upload = h.upload.getMockImplementation()!;
    h.upload.mockImplementation(async (...args: unknown[]) => {
      expect(upstream.pulls()).toBe(1);
      expect(h.attach).not.toHaveBeenCalled();
      expect(args[1]).toBeInstanceOf(ReadableStream);
      return upload(...args);
    });
    const result = await run();
    expect(result.isError).toBeUndefined();
    expect(h.upload).toHaveBeenCalledOnce();
    expect(h.attach).toHaveBeenCalledWith(
      expect.objectContaining({ productId, bytes: 520, filename: "guide.pdf" }),
      expect.objectContaining({ userId: "staff-1" }),
    );
    expect(h.remove).not.toHaveBeenCalled();
  });

  it.each([undefined, "512"])(
    "cancels and cleans an oversized stream with content-length %s",
    async (length) => {
      const upstream = source([pdf(512), new Uint8Array(6), new Uint8Array(4), new Uint8Array(4)], {
        length,
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => upstream.response),
      );
      const result = await run();
      expect(result.structuredContent?.error?.code).toBe("too_large");
      expect(upstream.cancel).toHaveBeenCalledOnce();
      expect(upstream.pulls()).toBeLessThan(4);
      expect(h.upload).toHaveBeenCalledOnce();
      expect(h.remove).toHaveBeenCalledWith([h.upload.mock.calls[0][0]]);
      expect(h.attach).not.toHaveBeenCalled();
    },
  );

  it("rejects a truncated source after upload and cleans its own object", async () => {
    const upstream = source([pdf(512)], { length: "515" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    const result = await run();
    expect(result.structuredContent?.error?.code).toBe("fetch_failed");
    expect(h.remove).toHaveBeenCalledWith([h.upload.mock.calls[0][0]]);
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("cleans its own object on a mid-stream source failure", async () => {
    const upstream = source([pdf(512), new Uint8Array(4)], { failAfter: 2 });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    const result = await run();
    expect(result.structuredContent?.error?.code).toBe("fetch_failed");
    expect(h.remove).toHaveBeenCalledWith([h.upload.mock.calls[0][0]]);
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("does not attach or remove a pre-existing object after an ambiguous upload error", async () => {
    const upstream = source([pdf(512), new Uint8Array(4)]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    h.upload.mockResolvedValue({ data: null, error: { message: "conflict" } });
    h.info.mockResolvedValue({
      data: { size: 512, userMetadata: { ilwirImportId: "somebody-else" } },
      error: null,
    });
    const result = await run();
    expect(result.structuredContent?.error?.code).toBe("upload_failed");
    expect(h.remove).not.toHaveBeenCalled();
    expect(h.attach).not.toHaveBeenCalled();
    expect(upstream.cancel).toHaveBeenCalledOnce();
  });

  it("rejects an upload that returns success before consuming the complete stream", async () => {
    const upstream = source([pdf(512), new Uint8Array(4)]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    h.upload.mockImplementation(
      async (_path: string, _body: unknown, options: { metadata: { ilwirImportId: string } }) => {
        h.importId = options.metadata.ilwirImportId;
        return { data: { path: _path }, error: null };
      },
    );
    const result = await run();
    expect(result.isError).toBe(true);
    expect(h.attach).not.toHaveBeenCalled();
    expect(upstream.cancel).toHaveBeenCalledOnce();
    expect(h.remove).toHaveBeenCalledWith([h.upload.mock.calls[0][0]]);
  });

  it("rejects a successfully uploaded object whose stored size differs", async () => {
    const upstream = source([pdf(512), new Uint8Array(4)]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    h.info.mockImplementation(async () => ({
      data: { size: 512, userMetadata: { ilwirImportId: h.importId } },
      error: null,
    }));
    const result = await run();
    expect(result.isError).toBe(true);
    expect(h.remove).toHaveBeenCalledWith([h.upload.mock.calls[0][0]]);
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("rejects an unsolicited partial-content response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(pdf(512), {
            status: 206,
            headers: { "content-range": "bytes 0-511/900" },
          }),
      ),
    );
    expect((await run()).structuredContent?.error?.code).toBe("fetch_failed");
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("rejects an advertised oversized file before upload", async () => {
    const upstream = source([pdf(512)], { length: "521" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    expect((await run()).structuredContent?.error?.code).toBe("too_large");
    expect(upstream.cancel).toHaveBeenCalledOnce();
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("cancels an invalid PDF before upload", async () => {
    const upstream = source([new Uint8Array(512).fill(65), new Uint8Array(4)]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    expect((await run()).structuredContent?.error?.code).toBe("type_rejected");
    expect(upstream.cancel).toHaveBeenCalledOnce();
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("cleans a marker-verified object after an upload error", async () => {
    const upstream = source([pdf(512), new Uint8Array(4)]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    h.upload.mockImplementation(
      async (_path: string, _body: unknown, options: { metadata: { ilwirImportId: string } }) => {
        h.importId = options.metadata.ilwirImportId;
        return { data: null, error: { message: "connection closed" } };
      },
    );
    expect((await run()).structuredContent?.error?.code).toBe("upload_failed");
    expect(h.remove).toHaveBeenCalledWith([h.upload.mock.calls[0][0]]);
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("fails closed and reports unconfirmed cleanup if the marker cannot be read", async () => {
    const upstream = source([pdf(512), new Uint8Array(4)]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    h.info.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    const result = await run();
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error?.message).toContain("cleanup could not be confirmed");
    expect(h.remove).not.toHaveBeenCalled();
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("keeps an uploaded object when the attach authority has an ambiguous failure", async () => {
    const upstream = source([pdf(512), new Uint8Array(4)]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => upstream.response),
    );
    h.attach.mockRejectedValue(new Error("response lost"));
    expect((await run()).structuredContent?.error?.code).toBe("attach_failed");
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("rejects unsafe URLs and fetch redirects", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("redirect denied");
    });
    vi.stubGlobal("fetch", fetchMock);
    h.safeUrl.mockRejectedValueOnce(new Error("blocked"));
    expect((await run()).structuredContent?.error?.code).toBe("url_blocked");
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await run()).structuredContent?.error?.code).toBe("fetch_failed");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ redirect: "error" }),
    );
    expect(h.upload).not.toHaveBeenCalled();
  });
});

describe("merchant uploaded digital asset", () => {
  it("checks only a signed range prefix and never downloads the full object", async () => {
    const cancel = vi.fn();
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(c) {
          pulls++;
          c.enqueue(pdf(512));
        },
        cancel,
      },
      { highWaterMark: 0 },
    );
    const fetchMock = vi.fn(
      async () =>
        new Response(body, { status: 206, headers: { "content-range": "bytes 0-511/520" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await run({ storage_path: storagePath, filename: "guide.pdf" });
    expect(result.isError).toBeUndefined();
    expect(h.sign).toHaveBeenCalledWith(storagePath, expect.any(Number));
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ headers: { Range: "bytes=0-511" }, redirect: "error" }),
    );
    expect(pulls).toBe(1);
    expect(cancel).toHaveBeenCalledOnce();
    expect(h.attach).toHaveBeenCalledWith(
      expect.objectContaining({ bytes: 520, storage_path: storagePath }),
      expect.objectContaining({ userId: "staff-1" }),
    );
    expect(h.remove).not.toHaveBeenCalled();
  });

  it.each([
    `digital/${productId}/../other/merchant.pdf`,
    `digital/${productId}/%2e%2e/merchant.pdf`,
    `digital/${productId}/nested/merchant.pdf`,
    `digital/${productId}/..\\merchant.pdf`,
  ])("rejects keys outside the minted single-object path %s", async (storage_path) => {
    const result = await run({ storage_path, filename: "guide.pdf" });
    expect(result.structuredContent?.error?.code).toBe("path_not_for_product");
    expect(h.list).not.toHaveBeenCalled();
    expect(h.attach).not.toHaveBeenCalled();
  });

  it.each([undefined, null, -1, NaN])(
    "refuses a missing or invalid stored size %s",
    async (size) => {
      h.list.mockResolvedValue({
        data: [{ name: "merchant.pdf", metadata: { size } }],
        error: null,
      });
      const result = await run({ storage_path: storagePath, filename: "guide.pdf" });
      expect(result.isError).toBe(true);
      expect(h.sign).not.toHaveBeenCalled();
      expect(h.attach).not.toHaveBeenCalled();
      expect(h.remove).not.toHaveBeenCalled();
    },
  );

  it.each([
    { status: 200, range: null, size: 8 },
    { status: 206, range: "bytes 1-7/8", size: 8 },
    { status: 206, range: "bytes 0-7/9", size: 8 },
    { status: 206, range: "bytes 0-511/520", size: 520 },
  ])(
    "rejects a missing, incorrect or truncated range response",
    async ({ status, range, size }) => {
      const headers = range ? { "content-range": range } : undefined;
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(pdf(8), { status, headers })),
      );
      h.list.mockResolvedValue({
        data: [{ name: "merchant.pdf", metadata: { size } }],
        error: null,
      });
      expect((await run({ storage_path: storagePath, filename: "guide.pdf" })).isError).toBe(true);
      expect(h.attach).not.toHaveBeenCalled();
      expect(h.remove).not.toHaveBeenCalled();
    },
  );

  it("preserves the merchant object when header inspection or attach fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(pdf(8), { status: 206, headers: { "content-range": "bytes 0-7/8" } }),
      ),
    );
    h.list.mockResolvedValue({
      data: [{ name: "merchant.pdf", metadata: { size: 8 } }],
      error: null,
    });
    h.attach.mockRejectedValue(new Error("attach failed"));
    const result = await run({ storage_path: storagePath, filename: "guide.pdf" });
    expect(result.structuredContent?.error?.code).toBe("attach_failed");
    expect(h.remove).not.toHaveBeenCalled();
  });
});

describe("installed Supabase SDK stream compatibility", () => {
  it("returns the ownership marker and stored size from the info endpoint", async () => {
    const request = vi.fn(async () =>
      Response.json({
        id: "object-id",
        version: "version-id",
        name: "test.pdf",
        bucket_id: "store-digital",
        size: 8,
        metadata: { ilwirImportId: "test-import" },
      }),
    );
    const client = createClient("https://example.test", "test-key", {
      global: { fetch: request as typeof fetch },
    });
    const result = await client.storage.from("store-digital").info("test.pdf");
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ size: 8, metadata: { ilwirImportId: "test-import" } });
  });

  it("passes the original readable stream through fetch with duplex half and the ownership metadata", async () => {
    let count = 0;
    const request = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.body).toBeInstanceOf(ReadableStream);
      expect((init as RequestInit & { duplex?: string }).duplex).toBe("half");
      const headers = new Headers(init?.headers);
      expect(headers.get("x-upsert")).toBe("false");
      expect(JSON.parse(atob(headers.get("x-metadata")!))).toEqual({
        ilwirImportId: "test-import",
      });
      const reader = (init?.body as ReadableStream<Uint8Array>).getReader();
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        count += part.value.byteLength;
      }
      return Response.json({ Id: "id", Key: "store-digital/test.pdf" });
    });
    const client = createClient("https://example.test", "test-key", {
      global: { fetch: request as typeof fetch },
    });
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(pdf(8));
        c.close();
      },
    });
    const result = await client.storage.from("store-digital").upload("test.pdf", stream, {
      upsert: false,
      metadata: { ilwirImportId: "test-import" },
    });
    expect(result.error).toBeNull();
    expect(count).toBe(8);
    expect(request).toHaveBeenCalledOnce();
  });
});
