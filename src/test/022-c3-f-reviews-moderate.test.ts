/**
 * C3-F (2026-10-25) — behaviour test for admin_reviews_moderate (the gap the coverage table recorded).
 *
 * REAL: the handler, maskContactInText (contact details in review text), and the reason rule.
 * STUBBED: the staff guard, the service read of session_reviews, and the user-scoped RPC
 * moderate_session_review (the audited authority that the handler calls; its own staff check lives in SQL).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const REVIEW = "22222222-2222-4222-8222-222222222222";
const SESSION = "33333333-3333-4333-8333-333333333333";

const h = vi.hoisted(() => ({
  guardOk: true,
  role: "tournament_manager" as string,
  reviewRows: [] as Array<Record<string, unknown>>,
  readError: null as { message: string } | null,
  rpcError: null as { message: string } | null,
  reads: 0,
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  COMPETITION_ROLES: ["admin", "super_admin", "tournament_manager"],
  STAFF_ROLES: ["admin", "super_admin", "moderator", "tournament_manager"],
  requireStaff: async () =>
    h.guardOk ? { ok: true, userId: "staff-1", role: h.role } : { ok: false, reason: "forbidden" },
  guardStaffError: () => ({
    isError: true,
    content: [{ type: "text", text: "[forbidden] Staff only." }],
  }),
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  supabaseServiceRole: () => ({
    from: (table: string) => {
      expect(table).toBe("session_reviews");
      const chain: any = {
        select: () => chain,
        order: () => chain,
        limit: () => chain,
        eq: () => chain,
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
          h.reads += 1;
          return Promise.resolve({ data: h.reviewRows, error: h.readError }).then(resolve, reject);
        },
      };
      return chain;
    },
  }),
  supabaseForUser: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      h.rpcCalls.push({ name, args });
      return { data: null, error: h.rpcError };
    },
  }),
}));

import tool from "@/lib/mcp/tools/admin-reviews-moderate";

type Input = {
  action: "list" | "hide" | "restore";
  session_id?: string;
  review_id?: string;
  reason: string;
  limit?: number;
};
const run = (input: Input) =>
  (tool as unknown as { handler: (i: unknown, c: unknown) => Promise<any> }).handler(
    { limit: 50, ...input },
    {},
  );
const payload = (res: any) => JSON.parse(res.content[0].text);

const REASON = "Abusive language toward a player";

beforeEach(() => {
  h.guardOk = true;
  h.role = "tournament_manager";
  h.reviewRows = [
    {
      id: REVIEW,
      session_id: SESSION,
      host_id: "host-1",
      stars: 2,
      tags: [],
      review_text: "Great court. Email coach@example.com or call +60 12-345 6789 for a refund.",
      status: "visible",
      consent_public: true,
      host_reply: null,
      created_at: "2026-10-20T10:00:00Z",
      moderated_at: null,
      moderation_reason: null,
    },
  ];
  h.readError = null;
  h.rpcError = null;
  h.reads = 0;
  h.rpcCalls.length = 0;
});

describe("admin_reviews_moderate: who may act and why", () => {
  it("refuses a non-staff caller before any read or moderation call", async () => {
    h.guardOk = false;
    const res = await run({ action: "hide", review_id: REVIEW, reason: REASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[forbidden]");
    expect(h.reads).toBe(0);
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("requires a reason of at least 8 characters before reading or moderating", async () => {
    const res = await run({ action: "hide", review_id: REVIEW, reason: "short" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[reason_required]");
    expect(h.rpcCalls).toHaveLength(0);
  });
});

describe("admin_reviews_moderate: list masks contact details and shows host_id to admins only", () => {
  it("masks an email and a phone number typed into review text", async () => {
    const out = payload(await run({ action: "list", reason: REASON }));
    const text = out.reviews[0].review_text as string;
    expect(text).not.toContain("coach@example.com");
    expect(text).not.toContain("+60 12-345 6789");
    expect(text).toContain("Great court.");
  });

  it("omits host_id for a non-admin staff role", async () => {
    h.role = "tournament_manager";
    const out = payload(await run({ action: "list", reason: REASON }));
    expect(out.reviews[0]).not.toHaveProperty("host_id");
  });

  it("returns host_id to an admin", async () => {
    h.role = "admin";
    const out = payload(await run({ action: "list", reason: REASON }));
    expect(out.reviews[0].host_id).toBe("host-1");
  });

  it("reports a read failure as a stable code, not the raw database text", async () => {
    h.readError = { message: "relation session_reviews leaked internals" };
    const res = await run({ action: "list", reason: REASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[reviews_read_failed]");
    expect(res.content[0].text).not.toContain("leaked internals");
  });
});

describe("admin_reviews_moderate: hide and restore go through the audited RPC with the reason", () => {
  it("hide sets the review hidden through moderate_session_review with the trimmed reason", async () => {
    const out = payload(await run({ action: "hide", review_id: REVIEW, reason: `  ${REASON}  ` }));
    expect(out).toEqual({ moderated: true, review_id: REVIEW, status: "hidden" });
    expect(h.rpcCalls).toEqual([
      { name: "moderate_session_review", args: { _review_id: REVIEW, _status: "hidden", _reason: REASON } },
    ]);
  });

  it("restore sets the review visible again", async () => {
    const out = payload(await run({ action: "restore", review_id: REVIEW, reason: REASON }));
    expect(out.status).toBe("visible");
    expect(h.rpcCalls[0].args._status).toBe("visible");
  });

  it("a hide or restore without a review_id is refused before any RPC", async () => {
    const res = await run({ action: "hide", reason: REASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[invalid_input]");
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("an RPC refusal returns a fixed moderation_failed message, never the raw database text", async () => {
    h.rpcError = { message: "new row violates policy for table session_reviews (internal)" };
    const res = await run({ action: "hide", review_id: REVIEW, reason: REASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[moderation_failed]");
    expect(res.content[0].text).not.toContain("internal");
  });
});
