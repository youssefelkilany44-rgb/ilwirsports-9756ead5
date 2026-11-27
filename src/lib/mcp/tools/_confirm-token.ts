/**
 * 022 M3 — actor-bound, single-use confirm tokens for the admin/staff MCP tools.
 *
 * Token layout (6 dot-separated fields, none of which can contain a dot):
 *   v2.<nonce>.<expMs>.<targetDigest>.<stateFingerprint>.<sigHex>
 *
 * - sig = HMAC-SHA256(service key, "v2|actor|tool|nonce|exp|targetDigest|fingerprint").
 *   The actor id and tool name are bound into the HMAC but not printed, so a token
 *   minted for one admin cannot be replayed by another, or against another tool.
 * - targetDigest is a SHA-256 of the target id, so a "." inside the target
 *   (e.g. feature flag key `store.checkout`) cannot shift field boundaries.
 * - Single use: redeemConfirmTokens() inserts each nonce into
 *   public.mcp_confirm_token_uses with the service role. A unique violation
 *   (23505) means the token was already spent.
 * - Expires 15 minutes after issue.
 *
 * The signing key is the same env var the publish confirm helper uses today
 * (SUPABASE_SERVICE_ROLE_KEY). There is no fallback: a missing key throws.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const CONFIRM_TOKEN_TTL_MS = 15 * 60 * 1000;
const TOKEN_VERSION = "v2";
const TOKEN_FIELD_COUNT = 6;
const UNIQUE_VIOLATION = "23505";

export type ConfirmTokenCode =
  | "confirm_token_invalid"
  | "confirm_token_stale"
  | "confirm_token_expired"
  | "confirm_token_used"
  | "confirm_token_unavailable";

export type ConfirmTokenEntry = {
  token: string;
  target: string;
  fingerprint: string;
};

function signingKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!key) throw new Error("confirm token unavailable: service key not configured");
  return key;
}

/** Stable fingerprint of the state the preview showed. */
export function fingerprintConfirmState(input: unknown): string {
  return createHash("sha256").update(JSON.stringify(input) ?? "null").digest("hex");
}

function digestTarget(target: string): string {
  return createHash("sha256").update(target, "utf8").digest("base64url");
}

function macFor(args: {
  actorId: string;
  tool: string;
  nonce: string;
  exp: string;
  targetDigest: string;
  fingerprint: string;
}): string {
  const body = [
    TOKEN_VERSION,
    args.actorId,
    args.tool,
    args.nonce,
    args.exp,
    args.targetDigest,
    args.fingerprint,
  ].join("|");
  return createHmac("sha256", signingKey()).update(body).digest("hex");
}

export function issueConfirmToken(args: {
  actorId: string;
  tool: string;
  target: string;
  fingerprint: string;
  nowMs?: number;
}): string {
  const nonce = randomBytes(16).toString("base64url");
  const exp = String((args.nowMs ?? Date.now()) + CONFIRM_TOKEN_TTL_MS);
  const targetDigest = digestTarget(args.target);
  const sig = macFor({
    actorId: args.actorId,
    tool: args.tool,
    nonce,
    exp,
    targetDigest,
    fingerprint: args.fingerprint,
  });
  return [TOKEN_VERSION, nonce, exp, targetDigest, args.fingerprint, sig].join(".");
}

export function verifyConfirmToken(args: {
  token: string;
  actorId: string;
  tool: string;
  target: string;
  fingerprint: string;
  nowMs?: number;
}): { ok: true; nonce: string } | { ok: false; code: ConfirmTokenCode } {
  const envelope = verifyConfirmTokenEnvelope(args);
  if (!envelope.ok) return envelope;
  if (envelope.fingerprint !== args.fingerprint) {
    return { ok: false, code: "confirm_token_stale" };
  }
  if (envelope.expired) return { ok: false, code: "confirm_token_expired" };
  return { ok: true, nonce: envelope.nonce };
}

/**
 * Verify the actor/tool/target signature without asserting that the caller's
 * current input still matches the signed fingerprint. Use only for read-only
 * reconciliation; an expired token may read its existing result but any new
 * mutation must still pass verifyConfirmToken with the current fingerprint.
 */
export function verifyConfirmTokenEnvelope(args: {
  token: string;
  actorId: string;
  tool: string;
  target: string;
  nowMs?: number;
}):
  | { ok: true; nonce: string; fingerprint: string; expired: boolean }
  | { ok: false; code: ConfirmTokenCode } {
  const parts = args.token.split(".");
  if (parts.length !== TOKEN_FIELD_COUNT || parts[0] !== TOKEN_VERSION) {
    return { ok: false, code: "confirm_token_invalid" };
  }
  const [, nonce, exp, targetDigest, fingerprint, sig] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];

  // The signature covers the token's own fields and the bound actor/tool, so a
  // forged or cross-actor token is "invalid" before any state is disclosed.
  const expected = macFor({
    actorId: args.actorId,
    tool: args.tool,
    nonce,
    exp,
    targetDigest,
    fingerprint,
  });
  // Buffer.from(hex) silently truncates odd or non-hex suffixes. Accept only the
  // canonical 32-byte lowercase signature issued by macFor, before decoding.
  if (!/^[0-9a-f]{64}$/.test(sig)) return { ok: false, code: "confirm_token_invalid" };
  const sigBuf = Buffer.from(sig, "hex");
  const expectedBuf = Buffer.from(expected, "hex");
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, code: "confirm_token_invalid" };
  }
  if (targetDigest !== digestTarget(args.target)) {
    return { ok: false, code: "confirm_token_invalid" };
  }
  const expMs = Number(exp);
  if (!Number.isFinite(expMs)) {
    return { ok: false, code: "confirm_token_expired" };
  }
  return { ok: true, nonce, fingerprint, expired: expMs <= (args.nowMs ?? Date.now()) };
}

/**
 * Verifies every entry first (so a partly valid set spends nothing), then
 * consumes each nonce. Call only at execute time, immediately before the write.
 */
export async function redeemConfirmTokens(
  sb: SupabaseClient,
  args: {
    actorId: string;
    tool: string;
    entries: ConfirmTokenEntry[];
    nowMs?: number;
  },
): Promise<{ ok: true } | { ok: false; code: ConfirmTokenCode }> {
  const nonces: string[] = [];
  for (const entry of args.entries) {
    const verified = verifyConfirmToken({
      token: entry.token,
      actorId: args.actorId,
      tool: args.tool,
      target: entry.target,
      fingerprint: entry.fingerprint,
      nowMs: args.nowMs,
    });
    if (!verified.ok) return { ok: false, code: verified.code };
    nonces.push(verified.nonce);
  }
  for (const nonce of nonces) {
    const { error } = await sb
      .from("mcp_confirm_token_uses")
      .insert({ nonce, actor_id: args.actorId, tool: args.tool });
    if (!error) continue;
    if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
      return { ok: false, code: "confirm_token_used" };
    }
    return { ok: false, code: "confirm_token_unavailable" };
  }
  return { ok: true };
}
