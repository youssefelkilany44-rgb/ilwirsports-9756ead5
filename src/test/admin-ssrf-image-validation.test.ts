import { describe, expect, it, vi } from "vitest";
import { assertSafeUrl, SsrfBlockedError } from "@/lib/ssrf-guard.server";

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockResolvedValue({ data: [{ role: "admin" }], error: null }),
    })),
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { _types: undefined, server: () => ({}) },
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});

describe("SSRF Guard", () => {
  it("blocks cloud metadata IP 169.254.169.254", async () => {
    await expect(assertSafeUrl("http://169.254.169.254/latest/meta-data")).rejects.toThrow(
      SsrfBlockedError,
    );
  });

  it("blocks loopback 127.0.0.1", async () => {
    await expect(assertSafeUrl("http://127.0.0.1/admin")).rejects.toThrow(SsrfBlockedError);
  });

  it("blocks private 10.x.x.x range", async () => {
    await expect(assertSafeUrl("http://10.0.0.5:8080/internal")).rejects.toThrow(SsrfBlockedError);
  });

  it("blocks private 192.168.x.x range", async () => {
    await expect(assertSafeUrl("http://192.168.1.1/router")).rejects.toThrow(SsrfBlockedError);
  });

  it("blocks localhost domain", async () => {
    await expect(assertSafeUrl("http://localhost:3000/api")).rejects.toThrow(SsrfBlockedError);
  });

  it("blocks internal domain suffixes", async () => {
    await expect(assertSafeUrl("http://metadata.google.internal/computeMetadata")).rejects.toThrow(
      SsrfBlockedError,
    );
  });

  it("blocks non-http(s) schemes", async () => {
    await expect(assertSafeUrl("file:///etc/passwd")).rejects.toThrow(SsrfBlockedError);
    await expect(assertSafeUrl("gopher://evil.com/")).rejects.toThrow(SsrfBlockedError);
  });

  it("validateProductImage returns error on SSRF target without network fetch", async () => {
    const mod = await import("@/lib/admin.functions");
    const supabaseMock = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ data: [{ role: "admin" }], error: null }),
      })),
      rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
    };

    const result = await (mod.validateProductImage as any)({
      data: { url: "http://169.254.169.254/latest/meta-data/" },
      context: { supabase: supabaseMock, userId: "00000000-0000-0000-0000-000000000001" },
    });

    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]).toMatch(/URL blocked by SSRF security guard/i);
  });
});
