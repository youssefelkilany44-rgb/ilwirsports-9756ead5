/**
 * 022 / lane RV / T180 (FR-084) — Turnstile & SHA-256 guest email hashing unit test
 * for `submitGuestSessionReview`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const h = vi.hoisted(() => ({
  turnstileResult: { ok: true } as { ok: boolean; reason?: string },
  turnstileCalls: [] as Array<Record<string, unknown>>,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  rpcError: null as { message: string } | null,
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    let validator: ((d: unknown) => unknown) | null = null;
    const chain: any = {
      inputValidator: (v: (d: unknown) => unknown) => {
        validator = v;
        return chain;
      },
      middleware: () => chain,
      handler: (fn: any) =>
        Object.assign(
          async (args: any) => {
            const parsed = validator ? validator(args?.data) : args?.data;
            return fn({ ...args, data: parsed, context: {} });
          },
          { handler: fn },
        ),
    };
    return chain;
  },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequestIP: () => "203.0.113.55",
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));

vi.mock("@/lib/turnstile.functions", () => ({
  verifyTurnstile: async (args: { data: Record<string, unknown> }) => {
    h.turnstileCalls.push(args.data);
    return h.turnstileResult;
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      h.rpcCalls.push({ fn, args });
      if (h.rpcError) {
        return { data: null, error: h.rpcError };
      }
      return { data: "99999999-9999-4999-8999-999999999999", error: null };
    },
  },
}));

import { submitGuestSessionReview } from "@/lib/session-reviews.functions";
import { hashGuestEmail } from "@/lib/session-review-hash.server";

const SESSION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

beforeEach(() => {
  h.turnstileResult = { ok: true };
  h.turnstileCalls = [];
  h.rpcCalls = [];
  h.rpcError = null;
});

describe("T180 submitGuestSessionReview Turnstile & email hashing", () => {
  it("verifies Turnstile token server-side and hashes guest_email with SHA-256 before calling RPC", async () => {
    const rawEmail = "  Guest.Reviewer@Example.COM ";
    const expectedHash = createHash("sha256")
      .update("guest.reviewer@example.com", "utf8")
      .digest("hex");

    expect(hashGuestEmail(rawEmail)).toBe(expectedHash);

    const res = await (submitGuestSessionReview as any)({
      data: {
        session_id: SESSION_ID,
        stars: 5,
        tags: ["friendly"],
        review_text: "Great atmosphere and fair play.",
        consent_public: true,
        guest_name: "  Zayd  ",
        guest_email: rawEmail,
        turnstile_token: "turnstile-valid-token-123456",
      },
    });

    expect(res).toEqual({
      ok: true,
      review_id: "99999999-9999-4999-8999-999999999999",
      status: "pending",
    });
    expect(h.turnstileCalls).toEqual([{ token: "turnstile-valid-token-123456" }]);
    expect(h.rpcCalls).toHaveLength(1);
    expect(h.rpcCalls[0].fn).toBe("submit_guest_session_review");
    expect(h.rpcCalls[0].args).toMatchObject({
      _session_id: SESSION_ID,
      _stars: 5,
      _tags: ["friendly"],
      _review_text: "Great atmosphere and fair play.",
      _consent_public: true,
      _guest_name: "Zayd",
      _guest_email_hash: expectedHash,
    });
    // Plain-text email never reaches the RPC payload
    expect(JSON.stringify(h.rpcCalls[0].args)).not.toContain("example.com");
    expect(JSON.stringify(h.rpcCalls[0].args)).not.toContain("@");
  });

  it("refuses submission before touching the database when Turnstile verification fails", async () => {
    h.turnstileResult = { ok: false, reason: "captcha_invalid" };

    await expect(
      (submitGuestSessionReview as any)({
        data: {
          session_id: SESSION_ID,
          stars: 4,
          tags: [],
          review_text: "Good run.",
          consent_public: true,
          guest_name: "Zayd",
          guest_email: "zayd@example.com",
          turnstile_token: "bad-turnstile-token-0000",
        },
      }),
    ).rejects.toThrow("captcha_invalid");

    expect(h.turnstileCalls).toHaveLength(1);
    expect(h.rpcCalls).toHaveLength(0);
  });
});
