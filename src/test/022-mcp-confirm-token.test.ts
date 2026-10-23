import { describe, expect, it, beforeEach } from "vitest";
import {
  CONFIRM_TOKEN_TTL_MS,
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
  verifyConfirmToken,
} from "@/lib/mcp/tools/_confirm-token";

const ACTOR = "11111111-1111-4111-8111-111111111111";
const OTHER_ACTOR = "22222222-2222-4222-8222-222222222222";
const TOOL = "admin_feature_flags";
const TARGET = "feature_flags:store.checkout";
const NOW = 1_800_000_000_000;

function makeSb(opts: { uniqueViolation?: boolean; failInsert?: boolean } = {}) {
  const used = new Set<string>();
  const inserts: Array<Record<string, unknown>> = [];
  const sb = {
    from: (table: string) => {
      if (table !== "mcp_confirm_token_uses") throw new Error(`Unexpected table ${table}`);
      return {
        insert: (row: Record<string, unknown>) => {
          inserts.push(row);
          if (opts.failInsert) return Promise.resolve({ data: null, error: { code: "08006", message: "down" } });
          if (used.has(String(row.nonce)) || opts.uniqueViolation) {
            return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate key" } });
          }
          used.add(String(row.nonce));
          return Promise.resolve({ data: null, error: null });
        },
      };
    },
  };
  return { sb: sb as any, inserts };
}

describe("022 M3 confirm tokens (_confirm-token)", () => {
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-secret-key-m3";
  });

  it("allows a fresh token for the same actor, tool, target and state, then consumes it once", async () => {
    const fingerprint = fingerprintConfirmState({ action: "set", flags: [{ key: "store.checkout" }] });
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: TARGET, fingerprint, nowMs: NOW });
    const { sb, inserts } = makeSb();

    const res = await redeemConfirmTokens(sb, {
      actorId: ACTOR,
      tool: TOOL,
      entries: [{ token, target: TARGET, fingerprint }],
      nowMs: NOW + 1000,
    });
    expect(res).toEqual({ ok: true });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({ actor_id: ACTOR, tool: TOOL });
    expect(typeof inserts[0]?.nonce).toBe("string");
  });

  it("refuses a replayed token with confirm_token_used", async () => {
    const fingerprint = fingerprintConfirmState({ action: "set" });
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: TARGET, fingerprint, nowMs: NOW });
    const { sb } = makeSb();
    const entries = [{ token, target: TARGET, fingerprint }];

    expect(await redeemConfirmTokens(sb, { actorId: ACTOR, tool: TOOL, entries, nowMs: NOW })).toEqual({ ok: true });
    const replay = await redeemConfirmTokens(sb, { actorId: ACTOR, tool: TOOL, entries, nowMs: NOW });
    expect(replay).toMatchObject({ ok: false, code: "confirm_token_used" });
  });

  it("refuses a token minted for another actor (actor id is bound into the HMAC)", () => {
    const fingerprint = fingerprintConfirmState({ action: "set" });
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: TARGET, fingerprint, nowMs: NOW });
    const res = verifyConfirmToken({
      token,
      actorId: OTHER_ACTOR,
      tool: TOOL,
      target: TARGET,
      fingerprint,
      nowMs: NOW,
    });
    expect(res).toMatchObject({ ok: false, code: "confirm_token_invalid" });
  });

  it("refuses a token for another tool", () => {
    const fingerprint = fingerprintConfirmState({ action: "set" });
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: TARGET, fingerprint, nowMs: NOW });
    const res = verifyConfirmToken({
      token,
      actorId: ACTOR,
      tool: "admin_user_action",
      target: TARGET,
      fingerprint,
      nowMs: NOW,
    });
    expect(res).toMatchObject({ ok: false, code: "confirm_token_invalid" });
  });

  it("refuses a token whose preview state changed (confirm_token_stale)", () => {
    const token = issueConfirmToken({
      actorId: ACTOR,
      tool: TOOL,
      target: TARGET,
      fingerprint: fingerprintConfirmState({ enabled: true }),
      nowMs: NOW,
    });
    const res = verifyConfirmToken({
      token,
      actorId: ACTOR,
      tool: TOOL,
      target: TARGET,
      fingerprint: fingerprintConfirmState({ enabled: false }),
      nowMs: NOW,
    });
    expect(res).toMatchObject({ ok: false, code: "confirm_token_stale" });
  });

  it("refuses an expired token after the 15-minute TTL", () => {
    expect(CONFIRM_TOKEN_TTL_MS).toBe(15 * 60 * 1000);
    const fingerprint = fingerprintConfirmState({ action: "set" });
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: TARGET, fingerprint, nowMs: NOW });
    const res = verifyConfirmToken({
      token,
      actorId: ACTOR,
      tool: TOOL,
      target: TARGET,
      fingerprint,
      nowMs: NOW + CONFIRM_TOKEN_TTL_MS,
    });
    expect(res).toMatchObject({ ok: false, code: "confirm_token_expired" });
  });

  it("accepts a dot inside the target (flag key store.checkout) without breaking parsing", () => {
    const fingerprint = fingerprintConfirmState({ flags: [{ key: "store.checkout" }] });
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: TARGET, fingerprint, nowMs: NOW });
    expect(token.split(".")).toHaveLength(6);
    const res = verifyConfirmToken({
      token,
      actorId: ACTOR,
      tool: TOOL,
      target: TARGET,
      fingerprint,
      nowMs: NOW,
    });
    expect(res.ok).toBe(true);
    // A different target that differs only by the dot position must not verify.
    const wrong = verifyConfirmToken({
      token,
      actorId: ACTOR,
      tool: TOOL,
      target: "feature_flags:store",
      fingerprint,
      nowMs: NOW,
    });
    expect(wrong).toMatchObject({ ok: false, code: "confirm_token_invalid" });
  });

  it("refuses a tampered token", () => {
    const fingerprint = fingerprintConfirmState({ action: "set" });
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: TARGET, fingerprint, nowMs: NOW });
    const parts = token.split(".");
    parts[2] = String(NOW + 60 * 60 * 1000); // extend expiry
    const res = verifyConfirmToken({
      token: parts.join("."),
      actorId: ACTOR,
      tool: TOOL,
      target: TARGET,
      fingerprint,
      nowMs: NOW,
    });
    expect(res).toMatchObject({ ok: false, code: "confirm_token_invalid" });
  });

  it("refuses when the audit-independent use table insert is unavailable (fail closed)", async () => {
    const fingerprint = fingerprintConfirmState({ action: "set" });
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: TARGET, fingerprint, nowMs: NOW });
    const { sb } = makeSb({ failInsert: true });
    const res = await redeemConfirmTokens(sb, {
      actorId: ACTOR,
      tool: TOOL,
      entries: [{ token, target: TARGET, fingerprint }],
      nowMs: NOW,
    });
    expect(res).toMatchObject({ ok: false, code: "confirm_token_unavailable" });
  });

  it("throws when the service signing secret is missing (no hardcoded fallback)", () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(() =>
      issueConfirmToken({
        actorId: ACTOR,
        tool: TOOL,
        target: TARGET,
        fingerprint: fingerprintConfirmState({ action: "set" }),
        nowMs: NOW,
      }),
    ).toThrow(/service key not configured/);
  });
});
