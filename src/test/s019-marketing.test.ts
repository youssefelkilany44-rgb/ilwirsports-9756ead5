// @vitest-environment node
/** MCP adapter tests; real transaction/cap/rollback proof is the native PG fixture. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ToolContext } from "@lovable.dev/mcp-js";
import promoTool from "@/lib/mcp/tools/admin-send-promo-campaign";
import { fingerprintConfirmState, issueConfirmToken } from "@/lib/mcp/tools/_confirm-token";

const mocks = vi.hoisted(() => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const committed = new Map<string, Record<string, unknown>>();
  const saved: Array<Record<string, unknown>> = [];
  const state: {
    roleAllowed: boolean;
    auditFails: boolean;
    writeError: { message: string; code?: string } | null;
    receiptPatch: Record<string, unknown>;
  } = { roleAllowed: true, auditFails: false, writeError: null, receiptPatch: {} };
  const client = {
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      if (name === "has_role") return { data: state.roleAllowed, error: null };
      const prior = committed.get(String(args.p_nonce));
      if (name === "omni_get_mcp_push_draft") {
        if (
          prior &&
          (prior.fingerprint !== args.p_fingerprint ||
            prior.intent_fingerprint !== args.p_intent_fingerprint)
        ) {
          return { data: null, error: { message: "mcp_push_draft_replay_mismatch" } };
        }
        return { data: prior ?? null, error: null };
      }
      if (name !== "omni_save_mcp_push_draft") throw new Error("Unexpected RPC");
      if (state.writeError) return { data: null, error: state.writeError };
      if (state.auditFails)
        return { data: null, error: { message: "mcp_push_draft_audit_failed" } };
      const payload = args.p_payload as Record<string, unknown>;
      const receipt = {
        campaign_id: "77777777-7777-4777-8777-777777777777",
        campaign_status: "draft",
        scheduled_at: payload.scheduled_at,
        requested_scheduled_at: payload.scheduled_at,
        audit_id: "88888888-8888-4888-8888-888888888888",
        fingerprint: args.p_fingerprint,
        intent_fingerprint: args.p_intent_fingerprint,
        source_product_id: null,
        channels_not_queued: [],
        target_segment: null,
        reason: args.p_reason,
        replayed: true,
      };
      saved.push(args);
      committed.set(String(args.p_nonce), receipt);
      return { data: { ...receipt, replayed: false, ...state.receiptPatch }, error: null };
    }),
    from: vi.fn(() => {
      throw new Error("Producer must use atomic RPC, never direct table writes");
    }),
  };
  return { calls, committed, saved, state, client };
});
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => mocks.client) }));

const actorId = "11111111-1111-4111-8111-111111111111";
const adminCtx = {
  isAuthenticated: () => true,
  getToken: () => "fixture-token",
  getUserId: () => actorId,
} as unknown as ToolContext;
type PromoInput = Parameters<typeof promoTool.handler>[0];
const promoArgs = (a: Pick<PromoInput, "title" | "body"> & Partial<PromoInput>): PromoInput => ({
  url: undefined,
  audience: undefined,
  scheduled_at: undefined,
  dry_run: undefined,
  reason: "Create a reviewed promo draft",
  confirm_token: undefined,
  trace_id: undefined,
  ...a,
});
type ToolResult = { isError?: boolean; structuredContent?: Record<string, unknown> };
const run = (input: PromoInput, context = adminCtx) =>
  promoTool.handler(input, context) as Promise<ToolResult>;
const repoFile = (rel: string) => resolve(process.cwd(), rel);
const read = (rel: string) => readFileSync(repoFile(rel), "utf8");
function pushCampaignsInsertColumns() {
  const types = read("src/integrations/supabase/types.ts");
  const table = types.indexOf("\n      push_campaigns: {");
  expect(table).toBeGreaterThan(-1);
  const start = types.indexOf("\n        Insert: {", table);
  const end = types.indexOf("\n        }", start);
  return [...types.slice(start, end).matchAll(/^ {10}([a-z0-9_]+)(\?)?:/gm)].map(
    (match) => match[1],
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-25T02:00:00.000Z"));
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-signing-key");
  mocks.calls.length = 0;
  mocks.saved.length = 0;
  mocks.committed.clear();
  mocks.client.from.mockClear();
  mocks.state.roleAllowed = true;
  mocks.state.auditFails = false;
  mocks.state.writeError = null;
  mocks.state.receiptPatch = {};
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("admin_send_promo_campaign draft and canonical approval contract", () => {
  it("dry_run uses real campaign columns, stays draft and consumes nothing", async () => {
    const cols = pushCampaignsInsertColumns();
    expect(cols.length).toBeGreaterThan(15);
    expect(cols).not.toContain("campaign_type");
    const res = await run(
      promoArgs({ title: "Kit offer", body: "Review the store", dry_run: true }),
    );
    const payload = res.structuredContent?.would_insert as Record<string, unknown>;
    expect(Object.keys(payload).filter((key) => !cols.includes(key))).toEqual([]);
    expect(payload).toMatchObject({ status: "draft", title: "Kit offer", created_by: actorId });
    expect(mocks.saved).toHaveLength(0);
    expect(mocks.calls.every((call) => call.name === "has_role")).toBe(true);
  });

  it("preview is read-only and its confirmation saves an audited draft with explicit next approval", async () => {
    const input = promoArgs({
      title: "Kit offer",
      body: "Review the store",
      url: "/store",
      scheduled_at: "2026-11-26T02:00:00.000Z",
    });
    const preview = await run(input);
    expect(preview.structuredContent).toMatchObject({
      mode: "preview",
      confirmation_scope: "save_draft_only",
      approval_required: true,
    });
    expect(mocks.calls.every((call) => call.name === "has_role")).toBe(true);
    expect(mocks.saved).toHaveLength(0);
    const result = await run({
      ...input,
      confirm_token: String(preview.structuredContent?.confirm_token),
    });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      state: "draft_saved",
      mode: "confirmed",
      audit_failed: false,
      queued_by_this_action: false,
      campaign: { id: "77777777-7777-4777-8777-777777777777", status: "draft" },
      channels_queued: [],
      provider_acceptance: "not_read",
      device_delivery: "not_read",
      next_tool: {
        name: "admin_campaign_action",
        arguments: {
          action: "schedule",
          campaign_id: "77777777-7777-4777-8777-777777777777",
          scheduled_at: input.scheduled_at,
          reason: input.reason,
        },
      },
    });
    expect(mocks.saved).toHaveLength(1);
    expect(mocks.saved[0]).toMatchObject({
      p_actor: actorId,
      p_tool: "admin_send_promo_campaign",
      p_reason: input.reason,
      p_payload: {
        title: input.title,
        body: input.body,
        url: "https://ilwirsports.app/store",
        category: "promos",
        created_by: actorId,
        is_test: false,
      },
    });
    expect(mocks.saved[0].p_payload).not.toHaveProperty("status");
    expect(mocks.saved[0].p_nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(mocks.client.from).not.toHaveBeenCalled();
    expect(mocks.calls.some((call) => call.name.includes("confirm_push_campaign"))).toBe(false);
  });

  it("changed inputs cannot spend a draft token", async () => {
    const input = promoArgs({ title: "Kit offer", body: "Review the store" });
    const preview = await run(input);
    const result = await run({
      ...input,
      body: "Changed offer",
      confirm_token: String(preview.structuredContent?.confirm_token),
    });
    expect(result.structuredContent?.error).toMatchObject({ code: "confirm_token_stale" });
    expect(mocks.saved).toHaveLength(0);
  });

  it("expired exact-token replay recovers the original receipt even after requested time", async () => {
    const input = promoArgs({
      title: "Kit offer",
      body: "Review the store",
      scheduled_at: "2026-11-25T02:02:00.000Z",
    });
    const preview = await run(input);
    const confirmedInput = {
      ...input,
      confirm_token: String(preview.structuredContent?.confirm_token),
    };
    await run(confirmedInput);
    vi.advanceTimersByTime(16 * 60 * 1000);
    const result = await run(confirmedInput);
    expect(result.structuredContent).toMatchObject({
      state: "draft_saved",
      mode: "reconciled",
      replayed: true,
      queued_by_this_action: false,
    });
    expect(mocks.saved).toHaveLength(1);
    const different = await run({ ...confirmedInput, reason: "Changed audited reason" });
    expect(different.structuredContent?.error).toMatchObject({
      code: "mcp_push_draft_replay_mismatch",
    });
  });

  it("audit failure is atomic and the same token is retryable", async () => {
    const input = promoArgs({ title: "Kit offer", body: "Review the store" });
    const preview = await run(input);
    const confirmedInput = {
      ...input,
      confirm_token: String(preview.structuredContent?.confirm_token),
    };
    mocks.state.auditFails = true;
    expect((await run(confirmedInput)).structuredContent?.error).toMatchObject({
      code: "mcp_push_draft_audit_failed",
    });
    expect(mocks.saved).toHaveLength(0);
    expect(mocks.committed.size).toBe(0);
    mocks.state.auditFails = false;
    expect((await run(confirmedInput)).structuredContent?.state).toBe("draft_saved");
    expect(mocks.saved).toHaveLength(1);
  });

  it("an unknown write outcome is sanitized and requires same-token reconciliation", async () => {
    const input = promoArgs({ title: "Kit offer", body: "Review the store" });
    const preview = await run(input);
    mocks.state.writeError = { message: "private database failure details" };
    const result = await run({
      ...input,
      confirm_token: String(preview.structuredContent?.confirm_token),
    });
    expect(result.structuredContent?.error).toMatchObject({
      code: "mcp_push_draft_outcome_unknown",
      message: expect.stringContaining("identical request and token"),
    });
    expect(JSON.stringify(result)).not.toContain("private database failure details");
  });

  it("missing draft authority has an actionable deployment error and no legacy fallback", async () => {
    const input = promoArgs({ title: "Kit offer", body: "Review the store" });
    const preview = await run(input);
    mocks.state.writeError = { message: "missing function", code: "PGRST202" };
    const result = await run({
      ...input,
      confirm_token: String(preview.structuredContent?.confirm_token),
    });
    expect(result.structuredContent?.error).toMatchObject({ code: "mcp_push_draft_not_deployed" });
    expect(mocks.saved).toHaveLength(0);
    expect(mocks.client.from).not.toHaveBeenCalled();
  });

  it.each([
    { title: "x".repeat(81), body: "Valid" },
    { title: "Valid", body: "x".repeat(241) },
  ])("refuses over-limit copy without truncation: $title", async (fields) => {
    const result = await run(promoArgs(fields));
    expect(result.structuredContent?.error).toMatchObject({ code: "invalid_input" });
    expect(mocks.saved).toHaveLength(0);
  });

  it("accepts canonical maximum lengths and preserves selected registration ids", async () => {
    const input = promoArgs({
      title: "x".repeat(80),
      body: "x".repeat(240),
      audience: {
        type: "tokens",
        user_ids: [actorId],
        registration_ids: ["22222222-2222-4222-8222-222222222222"],
      },
    });
    const result = await run(input);
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent?.preview).toMatchObject({
      title: input.title,
      body: input.body,
      audience: input.audience,
    });
  });

  it.each(["javascript:alert(1)", "https://other.example/offer", "//other.example/offer"])(
    "refuses unsupported URL %s",
    async (url) => {
      expect(
        (await run(promoArgs({ title: "Kit offer", body: "Review the store", url })))
          .structuredContent?.error,
      ).toMatchObject({ code: "invalid_input" });
      expect(mocks.saved).toHaveLength(0);
    },
  );
  it("rejects PII before issuing a token", async () => {
    expect(
      (await run(promoArgs({ title: "Kit offer", body: "Email ali@example.com" })))
        .structuredContent?.error,
    ).toMatchObject({ code: "pii_check_failed" });
    expect(mocks.saved).toHaveLength(0);
  });
  it("rejects non-admin and cross-actor confirmation", async () => {
    const input = promoArgs({ title: "Kit offer", body: "Review the store" });
    const preview = await run(input);
    const other = {
      ...adminCtx,
      getUserId: () => "22222222-2222-4222-8222-222222222222",
    } as ToolContext;
    const result = await run(
      { ...input, confirm_token: String(preview.structuredContent?.confirm_token) },
      other,
    );
    expect(result.structuredContent?.error).toMatchObject({ code: "confirm_token_invalid" });
    mocks.state.roleAllowed = false;
    expect((await run(input)).structuredContent?.error).toMatchObject({ code: "forbidden" });
    expect(mocks.saved).toHaveLength(0);
  });
  it("refuses an impossible newly-queued receipt instead of claiming a draft", async () => {
    const input = promoArgs({ title: "Kit offer", body: "Review the store" });
    const preview = await run(input);
    mocks.state.receiptPatch = { campaign_status: "queued" };
    const result = await run({
      ...input,
      confirm_token: String(preview.structuredContent?.confirm_token),
    });
    expect(result.structuredContent?.error).toMatchObject({
      code: "mcp_push_draft_receipt_unavailable",
    });
    expect(result.structuredContent).not.toHaveProperty("draft_saved");
  });
});

describe("producer token scope and preview failure", () => {
  it("refuses an unspent legacy queue token instead of promoting it to approval", async () => {
    const input = promoArgs({ title: "Kit offer", body: "Review the store" });
    const token = issueConfirmToken({
      actorId,
      tool: "admin_send_promo_campaign",
      target: "promo:create",
      fingerprint: fingerprintConfirmState({
        action: "create_promo",
        payload: {
          title: input.title,
          body: input.body,
          url: null,
          category: "promos",
          status: "queued",
          audience: { type: "all" },
          deep_link_target: { type: "store", id: null },
          scheduled_at: null,
          created_by: actorId,
          is_test: false,
        },
        reason: input.reason,
      }),
    });
    const result = await run({ ...input, confirm_token: token });
    expect(result.structuredContent?.error).toMatchObject({ code: "confirm_token_stale" });
    expect(mocks.saved).toHaveLength(0);
    expect(mocks.calls.some((call) => call.name.includes("confirm_push_campaign"))).toBe(false);
  });
  it("reports an unavailable read-only preview without inventing an uncertain write", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const result = await run(promoArgs({ title: "Kit offer", body: "Review the store" }));
    expect(result.structuredContent?.error).toMatchObject({
      code: "mcp_push_draft_preview_unavailable",
      message: expect.stringContaining("No draft was created"),
    });
    expect(mocks.saved).toHaveLength(0);
    expect(result.structuredContent).not.toHaveProperty("confirm_token");
  });
});

describe("promo MCP documentation coverage", () => {
  it("explains the two-step promo flow and marks the capability audited", () => {
    const instructions = read("src/lib/mcp/index.ts");
    const matrix = read("specs/005-mcp-staff-operations/capability-matrix.md");
    expect(instructions).toContain("admin_send_promo_campaign (preview -> confirm_token -> audit)");
    expect(matrix).toMatch(
      /\| `admin_send_promo_campaign` \|[^\n]*\| write \(preview → confirm_token → audited\) \|/,
    );
  });
});

describe("abandoned-cart cron migration (FR-019-11)", () => {
  const FILE = "supabase/migrations/20261009200300_s019_cart_abandon_cron.sql";
  const ROUTE = "src/routes/api/public/hooks/cart-abandonment.ts";
  const REFERENCE = "supabase/migrations/20260614082759_3b808a61-027e-4f44-8a7e-56e5bd834d1a.sql";
  const raw = read(FILE);
  /** SQL with `--` line comments removed, so prose cannot satisfy or trip an assertion. */
  const sql = raw
    .split("\n")
    .map((l) => l.replace(/--.*$/, ""))
    .join("\n");
  const squash = (s: string) => s.replace(/\s+/g, " ");

  it("starts with SET lock_timeout = '8s' as its first statement", () => {
    expect(sql.trim().startsWith("SET lock_timeout = '8s';")).toBe(true);
  });

  it("unschedules any existing job for this hook by command, then schedules it", () => {
    expect(sql).toMatch(
      /DO\s+\$\$[\s\S]*?FOR\s+\w+\s+IN\s+SELECT\s+jobid\s+FROM\s+cron\.job\s+WHERE\s+command\s+LIKE\s+'%hooks\/cart-abandonment%'[\s\S]*?PERFORM\s+cron\.unschedule\(/i,
    );
    expect(sql).toMatch(/cron\.schedule\(\s*'ilwir-cart-abandonment'\s*,\s*'\*\/15 \* \* \* \*'/);
    expect(sql.indexOf("cron.unschedule(")).toBeGreaterThan(-1);
    expect(sql.indexOf("cron.unschedule(")).toBeLessThan(sql.indexOf("cron.schedule("));
    // Exactly one schedule call: re-running leaves one job.
    expect(sql.match(/cron\.schedule\(/g)).toHaveLength(1);
  });

  it("calls the real cart-abandonment route on the cadence that route documents", () => {
    expect(existsSync(repoFile(ROUTE))).toBe(true);
    const route = read(ROUTE);
    expect(route).toContain('createFileRoute("/api/public/hooks/cart-abandonment")');
    expect(route).toMatch(/Suggested pg_cron cadence: every 15 minutes/);
    expect(sql).toContain("url := 'https://ilwirsports.app/api/public/hooks/cart-abandonment'");
  });

  it("loads the secret from Vault with the same expression as the existing hook crons", () => {
    const header =
      "'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')";
    expect(squash(read(REFERENCE))).toContain(squash(header));
    expect(squash(sql)).toContain(squash(header));
    expect(sql).toContain("net.http_post(");
  });

  it("contains no literal secret, key or token", () => {
    expect(raw).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/); // JWT (anon/service keys)
    expect(sql).not.toMatch(/vault\.create_secret\s*\(/i);
    expect(sql).not.toMatch(/\bapikey\b/i);
    expect(sql).not.toMatch(/service_role/i);
    expect(sql).not.toMatch(/Bearer\s+[A-Za-z0-9]/); // only `'Bearer ' || <vault lookup>`
    // No quoted literal that looks like key material (URLs are the only long literals).
    for (const m of sql.matchAll(/'([^']{32,})'/g)) {
      expect(m[1], `suspicious literal: ${m[1].slice(0, 12)}…`).toMatch(/:\/\/|\s|%/);
    }
  });

  it("grants nothing, drops nothing and is forward-only", () => {
    expect(sql).not.toMatch(/\bGRANT\b/i);
    expect(sql).not.toMatch(/\banon\b/i);
    expect(sql).not.toMatch(/\bDROP\s+(TABLE|COLUMN|SCHEMA)\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
  });
});
