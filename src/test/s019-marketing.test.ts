/**
 * Spec 019 · Lane P3 · T303 — marketing wiring.
 *
 *  - FR-019-10: `admin_send_promo_campaign` inserts ONLY real `push_campaigns`
 *    columns (live: `campaign_type` does not exist, so every insert failed).
 *  - FR-019-11: the abandoned-cart cron is in the migrations (repo = live),
 *    idempotent, and carries no secret literal.
 *
 * Hermetic: reads files from disk and mocks the Supabase client. No DB, no network.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ToolContext } from "@lovable.dev/mcp-js";
import promoTool from "@/lib/mcp/tools/admin-send-promo-campaign";

const mocks = vi.hoisted(() => {
  const inserted: Array<{ table: string; payload: Record<string, unknown> }> = [];
  const state: {
    insertResult: { data: unknown; error: { message: string } | null };
  } = { insertResult: { data: null, error: null } };
  const client = {
    rpc: vi.fn(async (name: string) =>
      name === "has_role" ? { data: true, error: null } : { data: null, error: null },
    ),
    from: vi.fn((table: string) => ({
      insert: (payload: Record<string, unknown>) => {
        inserted.push({ table, payload });
        return { select: () => ({ single: async () => state.insertResult }) };
      },
    })),
  };
  return { inserted, state, client };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => mocks.client) }));

const adminCtx = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-1",
} as unknown as ToolContext;

type PromoInput = Parameters<typeof promoTool.handler>[0];
/** Passes every optional key explicitly, as the repo's other MCP handler tests do. */
const promoArgs = (a: Pick<PromoInput, "title" | "body"> & Partial<PromoInput>): PromoInput => ({
  url: undefined,
  audience: undefined,
  scheduled_at: undefined,
  dry_run: undefined,
  ...a,
});

type ToolResult = {
  isError?: boolean;
  structuredContent?: {
    would_insert?: Record<string, unknown>;
    campaign?: { id?: string };
    error?: { code?: string; message?: string };
  };
};

const repoFile = (rel: string) => resolve(process.cwd(), rel);
const read = (rel: string) => readFileSync(repoFile(rel), "utf8");

/** Column names of `push_campaigns.Insert` in the generated Supabase types (schema truth). */
function pushCampaignsInsertColumns(): { all: string[]; required: string[] } {
  const types = read("src/integrations/supabase/types.ts");
  const table = types.indexOf("\n      push_campaigns: {");
  expect(table, "push_campaigns table missing from types.ts").toBeGreaterThan(-1);
  const start = types.indexOf("\n        Insert: {", table);
  const end = types.indexOf("\n        }", start);
  expect(start, "push_campaigns.Insert missing from types.ts").toBeGreaterThan(-1);
  const block = types.slice(start, end);
  const all: string[] = [];
  const required: string[] = [];
  for (const m of block.matchAll(/^ {10}([a-z0-9_]+)(\?)?:/gm)) {
    all.push(m[1]);
    if (!m[2]) required.push(m[1]);
  }
  return { all, required };
}

describe("admin_send_promo_campaign → push_campaigns (FR-019-10)", () => {
  const cols = pushCampaignsInsertColumns();

  beforeEach(() => {
    mocks.inserted.length = 0;
    mocks.client.from.mockClear();
    mocks.state.insertResult = {
      data: { id: "camp-1", status: "queued", scheduled_at: "2026-10-11T02:00:00.000Z" },
      error: null,
    };
  });

  it("reads a real column list from types.ts (guards against a vacuous subset check)", () => {
    expect(cols.all.length).toBeGreaterThan(15);
    expect(cols.required).toEqual(expect.arrayContaining(["title", "body"]));
    for (const real of [
      "audience",
      "body",
      "category",
      "deep_link_target",
      "image_url",
      "scheduled_at",
      "status",
      "title",
      "url",
      "created_by",
      "is_test",
    ]) {
      expect(cols.all, `${real} must be a push_campaigns column`).toContain(real);
    }
    expect(cols.all).not.toContain("campaign_type");
  });

  it("dry_run previews a payload whose keys are all real columns and inserts nothing", async () => {
    const res = (await promoTool.handler(
      promoArgs({ title: "Raya kit sale", body: "20% off all kits this weekend", dry_run: true }),
      adminCtx,
    )) as ToolResult;
    expect(res.isError).toBeFalsy();
    const payload = res.structuredContent?.would_insert ?? {};
    const keys = Object.keys(payload);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((k) => !cols.all.includes(k))).toEqual([]);
    expect(cols.required.filter((k) => !keys.includes(k))).toEqual([]);
    expect(payload).not.toHaveProperty("campaign_type");
    expect(payload.status).toBe("draft");
    expect(mocks.inserted).toHaveLength(0);
  });

  it("the real insert sends only real columns and returns the inserted id", async () => {
    const res = (await promoTool.handler(
      promoArgs({
        title: "Raya kit sale",
        body: "20% off all kits this weekend",
        url: "/store",
        audience: { type: "all" },
        scheduled_at: "2026-10-11T02:00:00.000Z",
      }),
      adminCtx,
    )) as ToolResult;

    expect(res.isError).toBeFalsy();
    expect(res.structuredContent?.campaign?.id).toBe("camp-1");

    expect(mocks.inserted).toHaveLength(1);
    const { table, payload } = mocks.inserted[0];
    expect(table).toBe("push_campaigns");
    const keys = Object.keys(payload);
    expect(keys.filter((k) => !cols.all.includes(k))).toEqual([]);
    expect(cols.required.filter((k) => !keys.includes(k))).toEqual([]);
    expect(payload).toMatchObject({
      title: "Raya kit sale",
      body: "20% off all kits this weekend",
      url: "/store",
      category: "promos",
      status: "queued",
      audience: { type: "all" },
      scheduled_at: "2026-10-11T02:00:00.000Z",
      created_by: "admin-1",
      is_test: false,
    });
  });

  it("surfaces a database insert failure instead of swallowing it", async () => {
    mocks.state.insertResult = {
      data: null,
      error: { message: 'column "campaign_type" of relation "push_campaigns" does not exist' },
    };
    const res = (await promoTool.handler(
      promoArgs({ title: "Raya kit sale", body: "20% off all kits" }),
      adminCtx,
    )) as ToolResult;
    expect(res.isError).toBe(true);
    expect(res.structuredContent?.error?.code).toBe("campaign_insert_failed");
    expect(res.structuredContent?.error?.message).toContain("campaign_type");
  });

  it("still rejects PII before any insert", async () => {
    const res = (await promoTool.handler(
      promoArgs({ title: "Raya kit sale", body: "Mail ali@example.com for a code" }),
      adminCtx,
    )) as ToolResult;
    expect(res.isError).toBe(true);
    expect(res.structuredContent?.error?.code).toBe("pii_check_failed");
    expect(mocks.inserted).toHaveLength(0);
  });

  it("is statically bound to the generated Insert type so drift fails tsc", () => {
    const src = read("src/lib/mcp/tools/admin-send-promo-campaign.ts");
    expect(src).not.toContain("campaign_type");
    expect(src).toMatch(/TablesInsert<"push_campaigns">/);
    // The `as never` cast on the insert is what hid the bad column from tsc.
    expect(src).not.toMatch(/\.insert\([^)]*as never/);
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
    const header = "'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')";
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
