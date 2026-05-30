/**
 * Smoke test: getStaffRole must no longer throw
 * "permission denied for table user_roles".
 *
 * The server fn reads role assignments via supabaseAdmin (service role)
 * after requireSupabaseAuth has validated the bearer token, so RLS on
 * public.user_roles cannot block the read.
 */
import { describe, expect, it, vi } from "vitest";

const selectMock = vi.fn().mockReturnThis();
const eqMock = vi.fn().mockResolvedValue({ data: [{ role: "admin" }], error: null });
const fromMock = vi.fn(() => ({ select: selectMock, eq: eqMock }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: fromMock },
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

describe("getStaffRole smoke test", () => {
  it("reads user_roles via admin client without permission errors", async () => {
    const mod = await import("@/lib/admin.functions");
    const result = await (mod.getStaffRole as any)({
      context: { supabase: {}, userId: "00000000-0000-0000-0000-000000000001" },
    });
    expect(fromMock).toHaveBeenCalledWith("user_roles");
    expect(eqMock).toHaveBeenCalledWith("user_id", "00000000-0000-0000-0000-000000000001");
    expect(result.isStaff).toBe(true);
    expect(result.roles).toContain("admin");
  });
});
