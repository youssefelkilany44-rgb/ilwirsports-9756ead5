/**
 * C3-F (2026-10-25) — behaviour test for admin_article_comments_moderate (the gap the coverage table recorded).
 *
 * REAL: the handler and its reason rule. STUBBED: the staff guard and the user-scoped RPC
 * moderate_article_comment (the audited authority; its staff check and audit row live in SQL).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const COMMENT = "44444444-4444-4444-8444-444444444444";

const h = vi.hoisted(() => ({
  guardOk: true,
  rpcError: null as { message: string } | null,
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STAFF_ROLES: ["admin", "super_admin", "moderator", "tournament_manager"],
  requireStaff: async () =>
    h.guardOk ? { ok: true, userId: "staff-1", role: "moderator" } : { ok: false, reason: "forbidden" },
  guardStaffError: () => ({
    isError: true,
    content: [{ type: "text", text: "[forbidden] Staff only." }],
  }),
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  supabaseForUser: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      h.rpcCalls.push({ name, args });
      return { data: null, error: h.rpcError };
    },
  }),
}));

import tool from "@/lib/mcp/tools/admin-article-comments-moderate";

const run = (input: Record<string, unknown>) =>
  (tool as unknown as { handler: (i: unknown, c: unknown) => Promise<any> }).handler(input, {});
const payload = (res: any) => JSON.parse(res.content[0].text);

const REASON = "Spam link to an unrelated shop";

beforeEach(() => {
  h.guardOk = true;
  h.rpcError = null;
  h.rpcCalls.length = 0;
});

describe("admin_article_comments_moderate: who may act and why", () => {
  it("refuses a non-staff caller before any moderation call", async () => {
    h.guardOk = false;
    const res = await run({ action: "hide", comment_id: COMMENT, reason: REASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[forbidden]");
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("requires a reason of at least 8 characters before moderating", async () => {
    const res = await run({ action: "hide", comment_id: COMMENT, reason: "spam" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[reason_required]");
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("rejects a comment id that is not a UUID at the schema boundary", async () => {
    const schema = (tool as unknown as { inputSchema: Record<string, { safeParse: (v: unknown) => { success: boolean } }> })
      .inputSchema;
    expect(schema.comment_id.safeParse("not-a-uuid").success).toBe(false);
    expect(schema.comment_id.safeParse(COMMENT).success).toBe(true);
  });
});

describe("admin_article_comments_moderate: hide and restore go through the audited RPC", () => {
  it("hide sets the comment hidden through moderate_article_comment with the trimmed reason", async () => {
    const out = payload(await run({ action: "hide", comment_id: COMMENT, reason: `  ${REASON}  ` }));
    expect(out).toEqual({ moderated: true, comment_id: COMMENT, status: "hidden" });
    expect(h.rpcCalls).toEqual([
      { name: "moderate_article_comment", args: { _comment_id: COMMENT, _status: "hidden", _reason: REASON } },
    ]);
  });

  it("restore sets the comment visible again", async () => {
    const out = payload(await run({ action: "restore", comment_id: COMMENT, reason: REASON }));
    expect(out.status).toBe("visible");
    expect(h.rpcCalls[0].args._status).toBe("visible");
  });

  it("an RPC refusal returns a fixed moderation_failed message, never the raw database text", async () => {
    h.rpcError = { message: "permission denied for function moderate_article_comment (internal)" };
    const res = await run({ action: "hide", comment_id: COMMENT, reason: REASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[moderation_failed]");
    expect(res.content[0].text).not.toContain("internal");
  });
});
