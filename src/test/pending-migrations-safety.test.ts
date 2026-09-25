/**
 * Packet D0: Store Schema & Migration Readiness Hardening.
 *
 * Hermetic and fast: reads migration SQL from disk (no DB, no network) and
 * drives `markOrderPaidWithFallback` against a mocked `supabaseAdmin`.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const mockState = vi.hoisted(() => ({
  calls: [] as Array<{ payload: any; col: string; val: string }>,
  nextErrors: [] as Array<any | null>,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table !== "orders") throw new Error(`unexpected table ${table}`);
      return {
        update: (payload: any) => ({
          eq: async (col: string, val: string) => {
            mockState.calls.push({ payload, col, val });
            const err = mockState.nextErrors.shift() ?? null;
            return { error: err, data: null };
          },
        }),
      };
    },
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { _types: undefined, server: () => ({}) },
}));

// Fresh-chain stub — avoids validator leakage across server fns inside
// admin.functions.ts (the same trick accept-admin-invite-error-codes uses).
vi.mock("@tanstack/react-start", () => {
  const createServerFn = () => {
    const chain: any = {
      _validator: null,
      middleware: () => chain,
      inputValidator: (v: any) => {
        chain._validator = v;
        return chain;
      },
      handler:
        (fn: any) =>
        (args: any = {}) =>
          fn({
            data: chain._validator ? chain._validator(args.data ?? {}) : args.data,
            context: args.context ?? { userId: "user-1", supabase: {} },
          }),
    };
    return chain;
  };
  return { createServerFn };
});

import { markOrderPaidWithFallback } from "@/lib/admin.functions";

const MIGRATIONS = [
  "supabase/migrations/20260912090000_admin_public_schema_metadata.sql",
  "supabase/migrations/20260912100000_public_catalogue_boundary_reconcile.sql",
  "supabase/migrations/20260912120000_orders_paid_at.sql",
];

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function stripLineComments(sql: string): string {
  return sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
}

function hasTruncateStatement(sql: string): boolean {
  return stripLineComments(sql)
    .split("\n")
    .some((line) => {
      if (/\brevoke\b/i.test(line) && /\btruncate\b/i.test(line)) return false;
      return /\bTRUNCATE\b/i.test(line);
    });
}

describe("pending migrations safety (Packet D0)", () => {
  it("all three pending migrations exist, hash deterministically, and are non-destructive", () => {
    const hashes: string[] = [];
    for (const file of MIGRATIONS) {
      const sql = readFileSync(file, "utf8");
      expect(sql.length).toBeGreaterThan(0);
      // Checksum stability: hashing the same bytes twice yields the same digest.
      const first = sha256(sql);
      const second = sha256(readFileSync(file, "utf8"));
      expect(first).toMatch(/^[0-9a-f]{64}$/);
      expect(second).toEqual(first);
      hashes.push(first);

      const body = stripLineComments(sql);
      expect(body).not.toMatch(/\bDROP\s+TABLE\b/i);
      expect(body).not.toMatch(/\bDROP\s+COLUMN\b/i);
      expect(body).not.toMatch(/\bDROP\s+SCHEMA\b/i);
      expect(hasTruncateStatement(sql)).toBe(false);
    }
    // Three distinct files — a copy/paste accident would collapse digests.
    expect(new Set(hashes).size).toBe(MIGRATIONS.length);
  });

  it("20260912090000 metadata RPC permits BOTH admin and super_admin", () => {
    const sql = readFileSync(
      "supabase/migrations/20260912090000_admin_public_schema_metadata.sql",
      "utf8",
    );
    expect(sql).toMatch(/has_role\([\s\S]*?['"]admin['"]/i);
    expect(sql).toMatch(/has_role\([\s\S]*?['"]super_admin['"]/i);
    // The guard must require BOTH checks to fail before raising (AND, not OR).
    expect(sql).toMatch(
      /has_role\(auth\.uid\(\),\s*'admin'::public\.app_role\)\s*IS NOT TRUE[\s\S]*AND[\s\S]*has_role\(auth\.uid\(\),\s*'super_admin'::public\.app_role\)\s*IS NOT TRUE/i,
    );
  });

  it("20260912120000 orders migration uses ADD COLUMN IF NOT EXISTS paid_at", () => {
    const sql = readFileSync("supabase/migrations/20260912120000_orders_paid_at.sql", "utf8");
    expect(sql).toMatch(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+paid_at/i);
  });

  it("manual receipt approval uses a pending-review CAS and retains paid_at fallback", () => {
    const src = readFileSync("src/lib/admin.functions.ts", "utf8");
    expect(src).toMatch(/export\s+async\s+function\s+markOrderPaidWithFallback/);
    const approval = src.slice(
      src.indexOf("async function finishManualPaymentApproval"),
      src.indexOf("export const listOrderPayments"),
    );
    expect(approval).toContain('.eq("status", "pending_review")');
    expect(approval).toContain('status: "paid", paid_at: new Date().toISOString()');
    expect(approval).toContain('updatePaidOrder({ status: "paid" })');
    expect(approval).toContain('if (!changed) throw new Error("ORDER_STATUS_CONFLICT');
  });
});

describe("markOrderPaidWithFallback resilience", () => {
  beforeEach(() => {
    mockState.calls = [];
    mockState.nextErrors = [];
    vi.restoreAllMocks();
  });

  it("normal update succeeds with paid_at in a single write", async () => {
    mockState.nextErrors = [null];
    const iso = "2026-09-12T12:00:00.000Z";
    await markOrderPaidWithFallback("order-1", iso);
    expect(mockState.calls).toHaveLength(1);
    expect(mockState.calls[0]).toMatchObject({
      col: "id",
      val: "order-1",
    });
    expect(mockState.calls[0].payload).toEqual({ status: "paid", paid_at: iso });
  });

  it("falls back to status-only update when paid_at column is missing (42703)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockState.nextErrors = [{ code: "42703", message: 'column "paid_at" does not exist' }, null];
    await markOrderPaidWithFallback("order-2", "2026-09-12T12:00:00.000Z");
    expect(mockState.calls).toHaveLength(2);
    expect(mockState.calls[0].payload).toEqual({
      status: "paid",
      paid_at: "2026-09-12T12:00:00.000Z",
    });
    // Fallback carries no paid_at key at all.
    expect(mockState.calls[1].payload).toEqual({ status: "paid" });
    expect(mockState.calls[1]).toMatchObject({ col: "id", val: "order-2" });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("[markOrderPaidWithFallback]"),
      expect.anything(),
    );
  });

  it("throws (never silently diverges) on unrecoverable database errors", async () => {
    mockState.nextErrors = [{ code: "500", message: "boom" }];
    await expect(markOrderPaidWithFallback("order-3")).rejects.toThrow(
      "Failed to update order status to paid: boom",
    );
    expect(mockState.calls).toHaveLength(1);
  });

  it("throws when the status-only fallback also fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockState.nextErrors = [
      { code: "42703", message: 'column "paid_at" does not exist' },
      { code: "500", message: "fallback boom" },
    ];
    await expect(markOrderPaidWithFallback("order-4")).rejects.toThrow(
      "Failed to update order status to paid: fallback boom",
    );
    expect(mockState.calls).toHaveLength(2);
  });
});
