import { z } from "zod";
import { issueConfirmToken, verifyConfirmToken } from "./tools/_confirm-token";

/** Read continuations reuse the established HMAC primitive, never its write redemption. */
const TOOL = "store_list_orders.page.v1";
const envelope = z
  .object({
    v: z.literal(1),
    offset: z.number().int().positive().max(1_000_000),
    snapshot: z.string().regex(/^[a-f0-9]{64}$/),
    proof: z
      .string()
      .regex(/^v2\.[A-Za-z0-9_-]{22}\.[0-9]{13}\.[A-Za-z0-9_-]{43}\.[a-f0-9]{64}\.[a-f0-9]{64}$/),
  })
  .strict();

export type OrderPageScope = {
  actorId: string;
  role: string;
  query: {
    status: string | null;
    paymentStatus: string | null;
    since: string | null;
    search: string;
    category: string;
    paymentMode: string;
    limit: number;
  };
};

function target(scope: OrderPageScope, offset: number): string {
  // Explicit fields and policy version make serialization stable and auditable.
  const q = scope.query;
  return JSON.stringify([
    "store.orders.read.v1",
    scope.role,
    q.status,
    q.paymentStatus,
    q.since,
    q.search,
    q.category,
    q.paymentMode,
    q.limit,
    offset,
  ]);
}

export function issueOrderPageCursor(
  scope: OrderPageScope,
  page: { offset: number; snapshot: string },
  nowMs?: number,
): string {
  const data = envelope.parse({
    v: 1,
    ...page,
    proof: issueConfirmToken({
      actorId: scope.actorId,
      tool: TOOL,
      target: target(scope, page.offset),
      fingerprint: page.snapshot,
      nowMs,
    }),
  });
  return Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
}

export function readOrderPageCursor(
  value: string,
  scope: OrderPageScope,
  nowMs?: number,
):
  | { ok: true; offset: number; snapshot: string }
  | { ok: false; code: "cursor_invalid" | "cursor_expired" | "cursor_unavailable" } {
  let parsed: z.infer<typeof envelope>;
  try {
    if (value.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(value))
      return { ok: false, code: "cursor_invalid" };
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value) return { ok: false, code: "cursor_invalid" };
    parsed = envelope.parse(JSON.parse(bytes.toString("utf8")));
  } catch {
    return { ok: false, code: "cursor_invalid" };
  }
  try {
    const verified = verifyConfirmToken({
      token: parsed.proof,
      actorId: scope.actorId,
      tool: TOOL,
      target: target(scope, parsed.offset),
      fingerprint: parsed.snapshot,
      nowMs,
    });
    if (!verified.ok)
      return {
        ok: false,
        code: verified.code === "confirm_token_expired" ? "cursor_expired" : "cursor_invalid",
      };
    return { ok: true, offset: parsed.offset, snapshot: parsed.snapshot };
  } catch {
    return { ok: false, code: "cursor_unavailable" };
  }
}
