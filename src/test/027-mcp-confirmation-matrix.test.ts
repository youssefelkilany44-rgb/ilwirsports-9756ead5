/**
 * 027 T033 (US5): the shared confirmation-token matrix.
 *
 * Every MCP write tool that needs a preview uses the same helper. These tests pin the exact
 * refusal for each way a token can be wrong, and prove the two properties the tools rely on:
 * a failed redemption spends nothing, and a successful one spends the nonce exactly once.
 *
 * The signing key is the service-role key, so a missing key must throw rather than fall back
 * to a weaker secret. Local evidence only; the deployed MCP registration is separate proof.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CONFIRM_TOKEN_TTL_MS,
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
  verifyConfirmToken,
} from "@/lib/mcp/tools/_confirm-token";

const ACTOR = "00000000-0000-4000-8000-000000000001";
const OTHER_ACTOR = "00000000-0000-4000-8000-000000000002";
const TOOL = "host_set_lineup";
const OTHER_TOOL = "host_move_player";
const TARGET = "lineup-settings:11111111-1111-4111-8111-111111111111";
const OTHER_TARGET = "lineup-settings:22222222-2222-4222-8222-222222222222";

const fingerprint = fingerprintConfirmState({
  session_id: "11111111-1111-4111-8111-111111111111",
  team_count: 2,
  formation: "1-2-1",
  bench_per_team: 4,
});
const changedFingerprint = fingerprintConfirmState({
  session_id: "11111111-1111-4111-8111-111111111111",
  team_count: 2,
  formation: "1-2-1",
  bench_per_team: 5,
});

function token(
  overrides: Partial<{ actorId: string; tool: string; target: string; nowMs: number }> = {},
) {
  return issueConfirmToken({
    actorId: overrides.actorId ?? ACTOR,
    tool: overrides.tool ?? TOOL,
    target: overrides.target ?? TARGET,
    fingerprint,
    nowMs: overrides.nowMs,
  });
}

function verify(
  overrides: Partial<{
    actorId: string;
    tool: string;
    target: string;
    fingerprint: string;
    nowMs: number;
  }> = {},
) {
  return verifyConfirmToken({
    token: token(),
    actorId: overrides.actorId ?? ACTOR,
    tool: overrides.tool ?? TOOL,
    target: overrides.target ?? TARGET,
    fingerprint: overrides.fingerprint ?? fingerprint,
    nowMs: overrides.nowMs,
  });
}

/** Minimal stand-in for the single-use ledger table: unique nonce, optional infrastructure failure. */
function ledgerClient(
  rows: Array<{ nonce: string }> = [],
  failure: { code?: string; message?: string } | null = null,
) {
  return {
    from: (table: string) => ({
      insert: async (payload: { nonce: string }) => {
        if (table !== "mcp_confirm_token_uses") {
          return { error: { message: `unexpected table ${table}` } };
        }
        if (failure) return { error: failure };
        if (rows.some((row) => row.nonce === payload.nonce)) {
          return { error: { code: "23505", message: "duplicate key" } };
        }
        rows.push({ nonce: payload.nonce });
        return { error: null };
      },
    }),
  } as never;
}

const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key-for-tests";
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
});

describe("verifyConfirmToken: one exact refusal per way a token can be wrong", () => {
  it("accepts the token it minted for the same actor, tool, target and state", () => {
    expect(verify()).toMatchObject({ ok: true });
  });

  it("refuses a missing token as invalid", () => {
    const result = verifyConfirmToken({
      token: "",
      actorId: ACTOR,
      tool: TOOL,
      target: TARGET,
      fingerprint,
    });
    expect(result).toEqual({ ok: false, code: "confirm_token_invalid" });
  });

  it("refuses a malformed token (wrong field count or version) as invalid", () => {
    for (const bad of [
      "v2.only.three",
      token().replace("v2.", "v1."),
      token().split(".").slice(0, 5).join("."),
    ]) {
      expect(
        verifyConfirmToken({ token: bad, actorId: ACTOR, tool: TOOL, target: TARGET, fingerprint }),
      ).toEqual({ ok: false, code: "confirm_token_invalid" });
    }
  });

  it("refuses a token minted for another actor", () => {
    expect(verify({ actorId: OTHER_ACTOR })).toEqual({ ok: false, code: "confirm_token_invalid" });
  });

  it("refuses a token minted for another tool", () => {
    expect(verify({ tool: OTHER_TOOL })).toEqual({ ok: false, code: "confirm_token_invalid" });
  });

  it("refuses a token minted for another target", () => {
    expect(verify({ target: OTHER_TARGET })).toEqual({ ok: false, code: "confirm_token_invalid" });
  });

  it("refuses a token whose previewed state changed as stale, not invalid", () => {
    expect(verify({ fingerprint: changedFingerprint })).toEqual({
      ok: false,
      code: "confirm_token_stale",
    });
  });

  it("refuses a token at and after its 15-minute expiry, and accepts it one millisecond before", () => {
    const issuedAt = 1_800_000_000_000;
    const at = (nowMs: number) =>
      verifyConfirmToken({
        token: token({ nowMs: issuedAt }),
        actorId: ACTOR,
        tool: TOOL,
        target: TARGET,
        fingerprint,
        nowMs,
      });
    expect(at(issuedAt + CONFIRM_TOKEN_TTL_MS - 1)).toMatchObject({ ok: true });
    expect(at(issuedAt + CONFIRM_TOKEN_TTL_MS)).toEqual({
      ok: false,
      code: "confirm_token_expired",
    });
  });

  it("throws when the signing key is not configured instead of falling back", () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(() => token()).toThrow(/service key not configured/);
  });
});

describe("redeemConfirmTokens: verify first, then spend exactly once", () => {
  it("spends the nonce and refuses the same token a second time", async () => {
    const rows: Array<{ nonce: string }> = [];
    const entry = { token: token(), target: TARGET, fingerprint };
    expect(
      await redeemConfirmTokens(ledgerClient(rows), {
        actorId: ACTOR,
        tool: TOOL,
        entries: [entry],
      }),
    ).toEqual({ ok: true });
    expect(rows).toHaveLength(1);
    expect(
      await redeemConfirmTokens(ledgerClient(rows), {
        actorId: ACTOR,
        tool: TOOL,
        entries: [entry],
      }),
    ).toEqual({ ok: false, code: "confirm_token_used" });
  });

  it("spends nothing when one entry in the set is invalid", async () => {
    const rows: Array<{ nonce: string }> = [];
    const result = await redeemConfirmTokens(ledgerClient(rows), {
      actorId: ACTOR,
      tool: TOOL,
      entries: [
        { token: token(), target: TARGET, fingerprint },
        { token: token(), target: TARGET, fingerprint: changedFingerprint },
      ],
    });
    expect(result).toEqual({ ok: false, code: "confirm_token_stale" });
    expect(rows).toHaveLength(0);
  });

  it("reports an unavailable ledger as such, not as a used token", async () => {
    const result = await redeemConfirmTokens(
      ledgerClient([], { code: "XX000", message: "connection reset" }),
      { actorId: ACTOR, tool: TOOL, entries: [{ token: token(), target: TARGET, fingerprint }] },
    );
    expect(result).toEqual({ ok: false, code: "confirm_token_unavailable" });
  });

  it("checks expiry before spending anything", async () => {
    const rows: Array<{ nonce: string }> = [];
    const result = await redeemConfirmTokens(ledgerClient(rows), {
      actorId: ACTOR,
      tool: TOOL,
      entries: [{ token: token(), target: TARGET, fingerprint }],
      nowMs: Date.now() + CONFIRM_TOKEN_TTL_MS + 1,
    });
    expect(result).toEqual({ ok: false, code: "confirm_token_expired" });
    expect(rows).toHaveLength(0);
  });
});
