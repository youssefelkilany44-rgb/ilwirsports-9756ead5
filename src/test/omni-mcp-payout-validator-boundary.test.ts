// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { markOrganizerPayoutFailed, markOrganizerPayoutPaid } from "@/lib/payouts.functions";
import { preparePayoutCommand } from "@/lib/mcp/payment-action-contracts.server";

const captured = vi.hoisted(() => ({ attempts: 0, validated: [] as unknown[] }));
interface ValidatorBuilder {
  middleware(items: unknown[]): ValidatorBuilder;
  inputValidator(parse: (value: unknown) => unknown): ValidatorBuilder;
  handler(handler: unknown): (input: { data: unknown }) => Promise<{ ok: true }>;
}
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse: (value: unknown) => unknown = (value) => value;
    const builder: ValidatorBuilder = {
      middleware: () => builder,
      inputValidator: (validator) => ((parse = validator), builder),
      // Run the actual validator installed by payouts.functions.ts, then stop.
      // The real business handler, middleware and database are not executed.
      handler:
        () =>
        async ({ data }) => {
          captured.attempts += 1;
          const validated = parse(data);
          captured.validated.push(validated);
          return { ok: true };
        },
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
const PAYOUT = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
beforeEach(() => {
  captured.attempts = 0;
  captured.validated = [];
});

describe("canonical payout validator mappings retained for owner repair", () => {
  it("maps the paid public fields into the real validator names", async () => {
    const command = preparePayoutCommand({
      action: "mark_payout",
      reason: "Reviewed bank transfer",
      payout_id: PAYOUT,
      payout_reference: "synthetic-reference",
      notes: "Owner supplied reference",
    });
    if (command.kind !== "paid") throw new Error("Expected paid mapping");
    expect(command.data).toEqual({
      payoutId: PAYOUT,
      hitpayPayoutId: "synthetic-reference",
      note: "Owner supplied reference",
    });
    await markOrganizerPayoutPaid({ data: command.data });
    expect(captured.validated).toEqual([command.data]);
  });
  it("maps failed reason and its fallback through the real validator", async () => {
    for (const failure_reason of ["Owner observed transfer failure", undefined]) {
      const command = preparePayoutCommand({
        action: "mark_payout",
        reason: "Reviewed bank transfer",
        payout_id: PAYOUT,
        payout_status: "failed",
        failure_reason,
      });
      if (command.kind !== "failed") throw new Error("Expected failed mapping");
      expect(command.data).toEqual({
        payoutId: PAYOUT,
        reason: failure_reason ?? "Reviewed bank transfer",
      });
      await markOrganizerPayoutFailed({ data: command.data });
    }
    expect(captured.validated).toHaveLength(2);
  });
  it("proves the legacy mismatched paid and failed payloads are rejected by real validators", async () => {
    const paid = {
      data: { payoutId: PAYOUT, payoutReference: "synthetic-reference", notes: "Old adapter key" },
    } as unknown as Parameters<typeof markOrganizerPayoutPaid>[0];
    const failed = {
      data: { payoutId: PAYOUT, failureReason: "Old adapter key" },
    } as unknown as Parameters<typeof markOrganizerPayoutFailed>[0];
    await expect(markOrganizerPayoutPaid(paid)).rejects.toThrow();
    await expect(markOrganizerPayoutFailed(failed)).rejects.toThrow();
    expect(captured.validated).toEqual([]);
  });
  it("rejects invalid normalized input before invoking any service boundary", () => {
    expect(() =>
      preparePayoutCommand({
        action: "mark_payout",
        reason: "Reviewed bank transfer",
        payout_id: PAYOUT,
        payout_reference: "",
      }),
    ).toThrow();
    expect(() =>
      preparePayoutCommand({
        action: "mark_payout",
        reason: "Reviewed bank transfer",
        payout_id: PAYOUT,
        payout_status: "failed",
        failure_reason: "x",
      }),
    ).toThrow();
    expect(captured.attempts).toBe(0);
  });
});
