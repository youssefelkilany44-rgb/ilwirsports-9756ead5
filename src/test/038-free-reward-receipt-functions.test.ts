// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
type CapturedServerFunction = {
  options: unknown;
  middleware: unknown[];
  validate: (raw: unknown) => unknown;
  handler: (input: unknown) => unknown;
};
const h = vi.hoisted(() => ({
  read: vi.fn(),
  auth: { name: "verified-auth" },
  functions: [] as Partial<CapturedServerFunction>[],
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: (options: unknown) => {
    const definition: Partial<CapturedServerFunction> = { options };
    const builder = {
      middleware: (items: unknown[]) => {
        definition.middleware = items;
        return builder;
      },
      inputValidator: (validate: (raw: unknown) => unknown) => {
        definition.validate = validate;
        return builder;
      },
      handler: (handler: CapturedServerFunction["handler"]) => {
        definition.handler = handler;
        h.functions.push(definition);
        return definition;
      },
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: h.auth }));
vi.mock("@/lib/store/free-reward-receipt.server", () => ({ readMyFreeRewardReceipt: h.read }));
import {
  getMyFreeProductRewardReceipt,
  getMyFreeProductReward,
  resolveFreeProductRewardScope,
} from "@/lib/store/free-reward.functions";

beforeEach(() =>
  h.read.mockReset().mockResolvedValue({ state: "unavailable", cart_eligibility: "not_evaluated" }),
);
describe("authenticated receipt server function", () => {
  it("uses verified middleware and its user-bound client, without a service actor", async () => {
    const fn = getMyFreeProductRewardReceipt as unknown as CapturedServerFunction;
    expect(fn.options).toEqual({ method: "GET" });
    expect(fn.middleware).toEqual([h.auth]);
    const client = { rpc: vi.fn() };
    const data = fn.validate(undefined);
    await fn.handler({ data, context: { userId: "verified-user", supabase: client } });
    expect(h.read).toHaveBeenCalledTimes(1);
    expect(h.read).toHaveBeenCalledWith(client, {}, expect.any(Function));
  });
  it("allows only order context and preserves the existing quote/scope exports", () => {
    const fn = getMyFreeProductRewardReceipt as unknown as CapturedServerFunction;
    expect(() => fn.validate({ user_id: "11111111-1111-4111-8111-111111111111" })).toThrow();
    expect(() => fn.validate({ actor: "11111111-1111-4111-8111-111111111111" })).toThrow();
    expect(() => fn.validate(null)).toThrow();
    expect((getMyFreeProductReward as unknown as CapturedServerFunction).middleware).toEqual([
      h.auth,
    ]);
    expect((resolveFreeProductRewardScope as unknown as CapturedServerFunction).options).toEqual({
      method: "POST",
    });
  });
});
