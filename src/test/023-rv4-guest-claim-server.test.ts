/* eslint-disable @typescript-eslint/no-explicit-any -- test fakes for the PostgREST builder and the auth context mirror the loose client shape */
/**
 * RV4 — server behaviour of the verified-email guest claim, with the Supabase clients faked.
 *
 * Proves:
 * - `submitGuestSessionReview` forwards the claim token as a SHA-256 hash and never the raw token;
 * - `requestGuestReviewClaim` returns ONE identical response for every outcome (unknown review,
 *   unknown email, wrong token, private session, provider error, rate limited) and only sends the
 *   sign-in link when the hashed email matches the review AND the session is public;
 * - the claim request is throttled per email hash and per IP, so guessing emails is bounded;
 * - the OTP redirect carries the review id and never an email address;
 * - `claimGuestReview` uses only the signed-in account's VERIFIED auth email, never a client-supplied
 *   one, and maps every database refusal to the same generic code.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const h = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  rpcError: null as null | { message: string },
  readErrors: {} as Record<string, { message: string } | undefined>,
  otpCalls: [] as Array<Record<string, any>>,
  otpError: null as null | { message: string },
  authUser: null as null | { id: string; email: string | null; email_confirmed_at: string | null },
  authUserError: null as null | { message: string },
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
      handler: (fn: any) => async (args: any) => {
        const parsed = validator ? validator(args?.data) : args?.data;
        return fn({ ...args, data: parsed, context: args?.context ?? {} });
      },
    };
    return chain;
  },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: (name: string) => (name === "cf-connecting-ip" ? "203.0.113.77" : undefined),
  getRequestIP: () => "203.0.113.77",
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/turnstile.functions", () => ({ verifyTurnstile: async () => ({ ok: true }) }));

vi.mock("@/integrations/supabase/client.server", () => {
  function builder(table: string) {
    const filters: Array<[string, unknown]> = [];
    let single = false;
    const run = () => {
      const source = h.tables[table] ?? [];
      const rows = source.filter((row) => filters.every(([c, v]) => row[c] === v));
      if (h.readErrors[table]) return { data: null, error: h.readErrors[table] };
      return single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null };
    };
    const api: any = {
      select: () => api,
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return api;
      },
      order: () => api,
      limit: () => api,
      maybeSingle: () => {
        single = true;
        return api;
      },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return api;
  }
  return {
    supabaseAdmin: {
      from: (table: string) => builder(table),
      rpc: async (fn: string, args: Record<string, unknown>) => {
        h.rpcCalls.push({ fn, args });
        if (h.rpcError) return { data: null, error: h.rpcError };
        if (fn === "claim_guest_session_review") {
          return { data: { claimed: true, reason: "claimed", status: "pending" }, error: null };
        }
        return { data: "99999999-9999-4999-8999-999999999999", error: null };
      },
      auth: {
        signInWithOtp: async (args: Record<string, any>) => {
          h.otpCalls.push(args);
          return { data: {}, error: h.otpError };
        },
        admin: {
          getUserById: async () => ({ data: { user: h.authUser }, error: h.authUserError }),
        },
      },
    },
  };
});

import {
  CLAIM_EMAIL_LIMIT,
  CLAIM_IP_LIMIT,
  claimGuestReview,
  requestGuestReviewClaim,
} from "@/lib/session-guest-claim.functions";
import { submitGuestSessionReview } from "@/lib/session-reviews.functions";
import { hashGuestEmail } from "@/lib/session-review-hash.server";
import { hashClaimToken } from "@/lib/session-guest-claim.server";
import { resetRateLimit } from "@/lib/rate-limit.server";

const HOST = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REVIEW = "99999999-9999-4999-8999-999999999999";
const EMAIL = "Guest.Player@Example.com";
const TOKEN = "claim-token-0123456789abcdef0123456789abcdef";

const emailHash = hashGuestEmail(EMAIL);
const tokenHash = hashClaimToken(TOKEN);

function seed({
  visibility = "public",
  guestEmailHash = emailHash,
  claimTokenHash = tokenHash as string | null,
  reviewerId = null as string | null,
  reviewerKind = "guest",
  sessionExists = true,
}: {
  visibility?: string;
  guestEmailHash?: string | null;
  claimTokenHash?: string | null;
  reviewerId?: string | null;
  reviewerKind?: string;
  sessionExists?: boolean;
} = {}) {
  h.tables = {
    session_reviews: [
      {
        id: REVIEW,
        session_id: SESSION,
        reviewer_id: reviewerId,
        reviewer_kind: reviewerKind,
        status: "pending",
        guest_email_hash: guestEmailHash,
        claim_token_hash: claimTokenHash,
      },
    ],
    sessions: sessionExists ? [{ id: SESSION, visibility, host_id: HOST }] : [],
  };
}

const request = (overrides: Record<string, unknown> = {}) =>
  requestGuestReviewClaim({
    data: { review_id: REVIEW, claim_token: TOKEN, guest_email: EMAIL, ...overrides },
  } as any);

beforeEach(() => {
  h.rpcCalls = [];
  h.rpcError = null;
  h.readErrors = {};
  h.otpCalls = [];
  h.otpError = null;
  h.authUser = {
    id: MEMBER,
    email: "  Member@Example.com ",
    email_confirmed_at: "2026-01-01T00:00:00Z",
  };
  h.authUserError = null;
  resetRateLimit();
  seed();
});

describe("submitGuestSessionReview forwards the claim token only as a hash", () => {
  it("sends the claim token hash and never the raw token or the email", async () => {
    const result = await (submitGuestSessionReview as any)({
      data: {
        session_id: SESSION,
        stars: 5,
        tags: ["friendly"],
        review_text: "Great atmosphere.",
        consent_public: true,
        guest_name: "Zayd",
        guest_email: EMAIL,
        turnstile_token: "turnstile-valid-token-123456",
        claim_token: TOKEN,
      },
    });

    expect(result).toMatchObject({ ok: true, review_id: REVIEW, status: "pending" });
    expect(h.rpcCalls).toHaveLength(1);
    expect(h.rpcCalls[0].fn).toBe("submit_guest_session_review");
    expect(h.rpcCalls[0].args).toMatchObject({
      _guest_email_hash: emailHash,
      _claim_token_hash: tokenHash,
    });
    const payload = JSON.stringify(h.rpcCalls[0].args);
    expect(payload).not.toContain("@");
    expect(payload).not.toContain(TOKEN);
  });

  it("still submits without a claim token (the review simply cannot be claimed)", async () => {
    await (submitGuestSessionReview as any)({
      data: {
        session_id: SESSION,
        stars: 4,
        tags: [],
        review_text: "Fine.",
        consent_public: false,
        guest_name: "Zayd",
        guest_email: EMAIL,
        turnstile_token: "turnstile-valid-token-123456",
      },
    });
    expect(h.rpcCalls[0].args).not.toHaveProperty("_claim_token_hash");
  });
});

describe("requestGuestReviewClaim sends one link, or says nothing", () => {
  it("emails the one-tap link when the hashed email, token and public session all match", async () => {
    const result = await request();

    expect(h.otpCalls).toHaveLength(1);
    expect(h.otpCalls[0]).toMatchObject({
      email: EMAIL,
      options: { shouldCreateUser: false },
    });
    expect(String(h.otpCalls[0].options.emailRedirectTo)).toContain(`claim_review=${REVIEW}`);
    expect(String(h.otpCalls[0].options.emailRedirectTo)).not.toContain("@");
    expect(result).toEqual({ ok: true });
  });

  it("returns the identical response for every outcome, so no branch is observable", async () => {
    const seen: unknown[] = [];

    seen.push(await request()); // matched
    seed({ guestEmailHash: hashGuestEmail("unknown@example.com") });
    seen.push(await request()); // unknown email
    seed({ claimTokenHash: hashClaimToken("another-browser-token") });
    seen.push(await request()); // wrong token
    seed({ visibility: "private" });
    seen.push(await request()); // private session
    seed({ reviewerId: MEMBER, reviewerKind: "member" });
    seen.push(await request()); // already claimed
    seed({ sessionExists: false });
    seen.push(await request()); // session gone
    h.tables = { session_reviews: [], sessions: [] };
    seen.push(await request()); // unknown review
    h.otpError = { message: "Signups not allowed for otp" };
    seed();
    seen.push(await request()); // provider refusal for an unknown account

    for (const value of seen) expect(value).toEqual({ ok: true });
  });

  it("sends nothing when the email hash does not match the review", async () => {
    seed({ guestEmailHash: hashGuestEmail("someone.else@example.com") });
    await request();
    expect(h.otpCalls).toEqual([]);
  });

  it("sends nothing when the claim token does not match the browser that posted", async () => {
    await request({ claim_token: "a-different-browser-token-0123456789abcdef" });
    expect(h.otpCalls).toEqual([]);
  });

  it("sends nothing for a review whose session is not public", async () => {
    seed({ visibility: "private" });
    await request();
    expect(h.otpCalls).toEqual([]);
  });

  it("sends nothing when the review is no longer a guest review", async () => {
    seed({ reviewerId: MEMBER, reviewerKind: "member" });
    await request();
    expect(h.otpCalls).toEqual([]);
  });

  it("throttles per email hash: a fourth request inside the window sends no link", async () => {
    for (let i = 0; i < CLAIM_EMAIL_LIMIT; i += 1) await request();
    expect(h.otpCalls).toHaveLength(CLAIM_EMAIL_LIMIT);

    await request();
    expect(h.otpCalls).toHaveLength(CLAIM_EMAIL_LIMIT);
  });

  it("throttles per IP across different emails, so one caller cannot spray addresses", async () => {
    for (let i = 0; i < CLAIM_IP_LIMIT + 3; i += 1) {
      const email = `probe${i}@example.com`;
      seed({ guestEmailHash: hashGuestEmail(email) });
      await request({ guest_email: email });
    }
    expect(h.otpCalls).toHaveLength(CLAIM_IP_LIMIT);
  });
});

describe("claimGuestReview uses the verified auth email only", () => {
  const claim = (userId: string | null = MEMBER) =>
    claimGuestReview({
      data: { review_id: REVIEW, claim_token: TOKEN },
      context: { userId },
    } as any);

  it("passes the hashed verified email and the hashed token to the database", async () => {
    await expect(claim()).resolves.toMatchObject({ ok: true, claimed: true });

    expect(h.rpcCalls).toHaveLength(1);
    expect(h.rpcCalls[0].fn).toBe("claim_guest_session_review");
    expect(h.rpcCalls[0].args).toEqual({
      p_review_id: REVIEW,
      p_user_id: MEMBER,
      p_email_hash: hashGuestEmail("  Member@Example.com "),
      p_claim_token_hash: tokenHash,
    });
    const payload = JSON.stringify(h.rpcCalls[0].args);
    expect(payload).not.toContain("@");
    expect(payload).not.toContain(TOKEN);
  });

  it("refuses an unconfirmed auth email before any database call", async () => {
    h.authUser = { id: MEMBER, email: "member@example.com", email_confirmed_at: null };
    await expect(claim()).rejects.toThrow(/claim_refused/);
    expect(h.rpcCalls).toEqual([]);
  });

  it("refuses an account with no email before any database call", async () => {
    h.authUser = { id: MEMBER, email: null, email_confirmed_at: null };
    await expect(claim()).rejects.toThrow(/claim_refused/);
    expect(h.rpcCalls).toEqual([]);
  });

  it("refuses a signed-out caller", async () => {
    await expect(claim(null)).rejects.toThrow(/authentication_required/);
    expect(h.rpcCalls).toEqual([]);
  });

  it("maps every database refusal to the same generic code", async () => {
    h.rpcError = { message: "claim_refused" };
    await expect(claim()).rejects.toThrow(/^claim_refused$/);
    h.rpcError = {
      message:
        'duplicate key value violates unique constraint "session_reviews_session_reviewer_unique"',
    };
    await expect(claim()).rejects.toThrow(/^claim_refused$/);
  });

  it("never returns an email address or a reviewer id", async () => {
    const result = await claim();
    expect(JSON.stringify(result)).not.toContain("@");
    expect(JSON.stringify(result)).not.toContain(MEMBER);
  });
});
