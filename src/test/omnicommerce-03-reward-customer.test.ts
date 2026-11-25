import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  read: vi.fn(),
  admin: { rpc: vi.fn() },
  auth: { verified: "session" },
  middleware: [] as unknown[],
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      middleware: (guards: unknown[]) => {
        h.middleware.push(...guards);
        return chain;
      },
      handler: (handler: unknown) => handler,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: h.auth,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: h.admin,
}));
vi.mock("@/lib/store/free-reward-quote.server", () => ({
  readFreeRewardQuote: h.read,
}));
import { getMyClaimRewardStatus } from "@/lib/store/free-reward-customer.functions";
const handler = getMyClaimRewardStatus as unknown as (input: {
  context: { userId: string };
  data?: unknown;
}) => Promise<unknown>;
describe("customer account reward adapter", () => {
  it("uses the verified context identity and the existing authoritative reader only", async () => {
    h.read.mockResolvedValueOnce({ status: "none", amount_cents: 0 });
    expect(h.middleware).toContain(h.auth);
    await expect(
      handler({
        context: { userId: "verified-account" },
        data: { userId: "different-account", percent: 100 },
      }),
    ).resolves.toEqual({ status: "none", amount_cents: 0 });
    expect(h.read).toHaveBeenCalledWith(h.admin, "verified-account");
    expect(h.admin.rpc).not.toHaveBeenCalled();
  });
  it("does not replace an unavailable reader with an invented reward", async () => {
    h.read.mockRejectedValueOnce(new Error("QUOTE_FREE_REWARD_UNAVAILABLE"));
    await expect(handler({ context: { userId: "verified-account" } })).rejects.toThrow(
      "QUOTE_FREE_REWARD_UNAVAILABLE",
    );
  });
  it("keeps the money authority dependency byte-for-byte pinned to Agent02 commit04cd3c0f4", () => {
    const bytes = readFileSync("src/lib/store/free-reward-quote.server.ts");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(
      "47f0b726e14bdec72d5715897861c99cca48baa968cae2e678309bfd4949a444",
    );
  });
});
