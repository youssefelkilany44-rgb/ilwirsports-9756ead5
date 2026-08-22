/**
 * P0 regression: listVisibleSponsors must NEVER throw an unhandled exception
 * during SSR / preview.
 *
 * The admin client (supabaseAdmin) is a lazy Proxy that throws on first access
 * when SUPABASE_SERVICE_ROLE_KEY is absent — which is exactly the case in
 * preview containers. Before the guard, that throw escaped the server fn and
 * crashed the whole page render. The SponsorDock is decorative, so the fn must
 * degrade to [] in every failure mode while returning real rows in production.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fromMock = vi.fn();

vi.mock("@/integrations/supabase/client.server", () => ({
  // Getter mirrors the real lazy Proxy: touching `.from` runs the factory,
  // which throws when the service-role key is missing.
  get supabaseAdmin() {
    return { from: fromMock };
  },
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = { handler: (fn: any) => fn };
  return { createServerFn: () => chain };
});

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  fromMock.mockReset();
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("listVisibleSponsors preview safety", () => {
  it("short-circuits to [] when the service-role key is missing (never touches the admin client)", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const mod = await import("@/lib/sponsors.functions");
    const result = await (mod.listVisibleSponsors as any)();
    expect(result).toEqual([]);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("short-circuits to [] when the Supabase URL is missing", async () => {
    delete process.env.SUPABASE_URL;
    const mod = await import("@/lib/sponsors.functions");
    const result = await (mod.listVisibleSponsors as any)();
    expect(result).toEqual([]);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("catches a thrown client/runtime error and degrades to []", async () => {
    fromMock.mockImplementation(() => {
      throw new Error("Missing Supabase environment variable(s)");
    });
    const mod = await import("@/lib/sponsors.functions");
    const result = await (mod.listVisibleSponsors as any)();
    expect(result).toEqual([]);
  });

  it("returns [] on a resolved query error", async () => {
    const chain: any = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } }),
    };
    fromMock.mockReturnValue(chain);
    const mod = await import("@/lib/sponsors.functions");
    const result = await (mod.listVisibleSponsors as any)();
    expect(result).toEqual([]);
  });

  it("returns sponsor rows on the happy path", async () => {
    const rows = [
      { id: "1", name: "Acme", tagline: null, description: null, logo_url: null, website: null, tier: null, glow_color: null, sort_order: 0 },
    ];
    const chain: any = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: rows, error: null }),
    };
    fromMock.mockReturnValue(chain);
    const mod = await import("@/lib/sponsors.functions");
    const result = await (mod.listVisibleSponsors as any)();
    expect(result).toEqual(rows);
    expect(fromMock).toHaveBeenCalledWith("sponsors");
  });
});
