/**
 * C3-E (2026-10-25) — staff_set_season_playoff_size, the one staff write path for the season's
 * playoff size (qualifier_rules.top_n). Behaviour test: the real tool handler and the real playoff
 * reader; the staff guard, the audit writer and the confirm-token store are stubbed, and the token
 * store really binds fingerprints so stale and forged tokens are refused.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const SEASON = "11111111-1111-4111-8111-111111111111";

const h = vi.hoisted(() => ({
  guardOk: true,
  season: null as Record<string, unknown> | null,
  rule: null as { season_id: string; top_n: number } | null,
  upserts: [] as Array<{ row: Record<string, unknown>; options: unknown }>,
  audits: [] as Array<{ action: string; extra: Record<string, unknown> }>,
  auditThrows: false,
  tokens: new Map<string, { fingerprint: string; target: string }>(),
  seq: 0,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  COMPETITION_ROLES: ["admin", "super_admin", "tournament_manager"],
  requireStaff: async () =>
    h.guardOk ? { ok: true, userId: "staff-1", role: "tournament_manager" } : { ok: false, reason: "forbidden" },
  guardStaffError: () => ({
    isError: true,
    content: [{ type: "text", text: "[forbidden] Competition staff only." }],
  }),
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  supabaseServiceRole: () => fakeClient(),
}));

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({
  logAdminMutation: async (_sb: unknown, _actor: string, action: string, opts: { extra: Record<string, unknown> }) => {
    if (h.auditThrows) throw new Error("audit store unavailable");
    h.audits.push({ action, extra: opts.extra });
  },
}));

vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (state: unknown) => JSON.stringify(state),
  issueConfirmToken: ({ target, fingerprint }: { target: string; fingerprint: string }) => {
    h.seq += 1;
    const token = `tok-${h.seq}`;
    h.tokens.set(token, { fingerprint, target });
    return token;
  },
  redeemConfirmTokens: async (
    _sb: unknown,
    args: { entries: Array<{ token: string; target: string; fingerprint: string }> },
  ) => {
    const entry = args.entries[0];
    const stored = h.tokens.get(entry.token);
    if (!stored) return { ok: false, code: "confirm_token_invalid" };
    if (stored.target !== entry.target) return { ok: false, code: "confirm_token_invalid" };
    if (stored.fingerprint !== entry.fingerprint) return { ok: false, code: "confirm_token_stale" };
    h.tokens.delete(entry.token);
    return { ok: true };
  },
}));

/** Only the two tables the tool reads and writes; anything else fails the test loudly. */
function fakeClient() {
  return {
    from: (table: string) => {
      if (table === "league_seasons") {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({ data: h.season, error: null }),
        };
        return chain;
      }
      if (table === "qualifier_rules") {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({ data: h.rule, error: null }),
          upsert: async (row: Record<string, unknown>, options: unknown) => {
            h.upserts.push({ row, options });
            h.rule = { season_id: String(row.season_id), top_n: Number(row.top_n) };
            return { error: null };
          },
        };
        return chain;
      }
      throw new Error(`unexpected table in playoff-size tool: ${table}`);
    },
  };
}

import tool from "@/lib/mcp/tools/staff-season-playoff-size";

const run = (input: Record<string, unknown>) =>
  (tool as unknown as { handler: (i: unknown, c: unknown) => Promise<any> }).handler(input, {});
const payload = (res: any) => JSON.parse(res.content[0].text);
const REASON = "Eight is too many for a six-team division";

beforeEach(() => {
  h.guardOk = true;
  h.season = { id: SEASON, name: "Spring", status: "active" };
  h.rule = null;
  h.upserts.length = 0;
  h.audits.length = 0;
  h.auditThrows = false;
  h.tokens.clear();
  h.seq = 0;
});

describe("staff_set_season_playoff_size: who may act and what is refused", () => {
  it("refuses a non-staff caller before reading or writing anything", async () => {
    h.guardOk = false;
    const res = await run({ season_id: SEASON, top_n: 4, reason: REASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[forbidden]");
    expect(h.upserts).toHaveLength(0);
  });

  it("returns not_found for a season that does not exist", async () => {
    h.season = null;
    const res = await run({ season_id: SEASON, top_n: 4, reason: REASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[not_found]");
    expect(h.upserts).toHaveLength(0);
  });

  it("refuses to change the size of a closed season, because its playoff already exists", async () => {
    h.season = { id: SEASON, name: "Spring", status: "completed" };
    const res = await run({ season_id: SEASON, top_n: 4, reason: REASON });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[season_closed]");
    expect(h.upserts).toHaveLength(0);
  });

  it("the schema keeps the size in 2..64 and the reason at 8 characters or more", () => {
    const schema = (tool as unknown as { inputSchema: Record<string, { safeParse: (v: unknown) => { success: boolean } }> })
      .inputSchema;
    expect(schema.top_n.safeParse(1).success).toBe(false);
    expect(schema.top_n.safeParse(65).success).toBe(false);
    expect(schema.top_n.safeParse(2).success).toBe(true);
    expect(schema.top_n.safeParse(64).success).toBe(true);
    expect(schema.reason.safeParse("short").success).toBe(false);
  });
});

describe("staff_set_season_playoff_size: preview, bound confirm, write, audit", () => {
  it("the preview reports the current size (8 with no rule row) and the proposed size, and writes nothing", async () => {
    const out = payload(await run({ season_id: SEASON, top_n: 4, reason: REASON }));
    expect(out).toMatchObject({ mode: "preview", current_top_n: 8, proposed_top_n: 4, changes: true });
    expect(out.confirm_token).toMatch(/^tok-/);
    expect(h.upserts).toHaveLength(0);
  });

  it("the preview says there is nothing to confirm when the season already uses that size", async () => {
    h.rule = { season_id: SEASON, top_n: 4 };
    const out = payload(await run({ season_id: SEASON, top_n: 4, reason: REASON }));
    expect(out).toMatchObject({ current_top_n: 4, changes: false });
    expect(out.next_action).toContain("Nothing to confirm");
  });

  it("the confirm saves the size, audits the change from and to with the reason, and reports no audit failure", async () => {
    const preview = payload(await run({ season_id: SEASON, top_n: 4, reason: REASON }));
    const out = payload(await run({ season_id: SEASON, top_n: 4, reason: REASON, confirm_token: preview.confirm_token }));
    expect(out).toMatchObject({ ok: true, mode: "confirmed", audit_failed: false, from_top_n: 8, top_n: 4 });
    expect(h.upserts).toHaveLength(1);
    expect(h.upserts[0].row).toMatchObject({ season_id: SEASON, top_n: 4 });
    expect(h.upserts[0].options).toEqual({ onConflict: "season_id" });
    expect(h.audits).toHaveLength(1);
    expect(h.audits[0].action).toBe("season_playoff_size.set");
    expect(h.audits[0].extra).toMatchObject({ season_id: SEASON, from_top_n: 8, to_top_n: 4, reason: REASON });
  });

  it("a size that changed after the preview refuses the stale token and writes nothing", async () => {
    const preview = payload(await run({ season_id: SEASON, top_n: 4, reason: REASON }));
    h.rule = { season_id: SEASON, top_n: 6 };
    const res = await run({ season_id: SEASON, top_n: 4, reason: REASON, confirm_token: preview.confirm_token });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("confirm_token_stale");
    expect(h.upserts).toHaveLength(0);
    expect(h.audits).toHaveLength(0);
  });

  it("a forged token is refused and writes nothing", async () => {
    const res = await run({ season_id: SEASON, top_n: 4, reason: REASON, confirm_token: "forged" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("confirm_token_invalid");
    expect(h.upserts).toHaveLength(0);
  });

  it("a token cannot be replayed: the second confirm with the same token is refused", async () => {
    const preview = payload(await run({ season_id: SEASON, top_n: 4, reason: REASON }));
    await run({ season_id: SEASON, top_n: 4, reason: REASON, confirm_token: preview.confirm_token });
    const replay = await run({ season_id: SEASON, top_n: 4, reason: REASON, confirm_token: preview.confirm_token });
    expect(replay.isError).toBe(true);
    expect(h.upserts).toHaveLength(1);
  });

  it("an audit failure after the save is surfaced with a trace id, never hidden as a success", async () => {
    const preview = payload(await run({ season_id: SEASON, top_n: 4, reason: REASON }));
    h.auditThrows = true;
    const out = payload(await run({ season_id: SEASON, top_n: 4, reason: REASON, confirm_token: preview.confirm_token }));
    expect(out).toMatchObject({ ok: true, audit_failed: true });
    expect(out.trace_id).toMatch(/[0-9a-f-]{36}/);
    expect(h.upserts).toHaveLength(1);
  });
});
