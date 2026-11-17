import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { boundedDailyLimit, claimDailyArticleSlot, malaysiaDate } from "@/lib/article-agent-budget.server";
import { normalizedMemoryEntry, topicKey } from "@/lib/article-agent-memory.server";
import { previousMalaysiaWeek, weeklyReportIsDue } from "@/lib/article-agent-weekly.server";

describe("Spec036 R20 autonomous editorial budgeting, memory and weekly digest", () => {
  it("uses Malaysia dates and a hard ten-attempt daily ceiling", () => {
    expect(malaysiaDate(new Date("2026-11-09T16:01:00Z"))).toBe("2026-11-10");
    expect(boundedDailyLimit(99)).toBe(10);
    expect(boundedDailyLimit(-2)).toBe(0);
    expect(boundedDailyLimit(4)).toBe(4);
  });

  it("calculates a previous complete Malaysian calendar week before emailing", () => {
    const before = new Date("2026-11-16T00:59:59Z"); // Mon 08:59 MYT
    const after = new Date("2026-11-16T01:00:01Z"); // Mon 09:00 MYT
    expect(previousMalaysiaWeek(after)).toEqual({
      start: "2026-11-09", end: "2026-11-16", label: "2026-11-09 to 2026-11-15",
    });
    expect(weeklyReportIsDue(before)).toBe(false);
    expect(weeklyReportIsDue(after)).toBe(true);
  });

  it("keeps memory bounded, canonical and free of arbitrary source IDs", () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(topicKey("product", id)).toBe(`product:${id}`);
    const row = normalizedMemoryEntry({
      key: `product:${id}`,
      kind: "product",
      state: "deferred",
      sourceIds: [id, "player@example.com", "private-session-token"],
      keywords: ["futsal in KL", "<script>alert(1)</script>"],
      action: "verify_source",
      canonicalUrl: "https://ilwirsports.app/blog/verified-guide",
      retryHours: 24,
    });
    expect(row.source_ids).toEqual([id]);
    expect(row.keywords).toEqual(["futsal in KL"]);
    expect(row.next_review_at).toBeTruthy();
    expect(() => normalizedMemoryEntry({
      key: `product:${id}`, kind: "product", state: "published", action: "publish",
      canonicalUrl: "https://other.example.com/blog/copy",
    })).toThrow();
  });

  it("never consumes more than ten unique slots even when workers race", async () => {
    const occupied = new Map<number, { status: string; detail: string | null }>();
    let next = 0;
    function chain() {
      let slot = 0;
      let status = "";
      let detail: string | null = null;
      let query = "";
      return {
        insert(value: any) {
          slot = value.slot;
          query = "insert";
          return this;
        },
        update(_value: any) {
          query = "update";
          return this;
        },
        eq(field: string, value: any) {
          if (field === "slot") slot = value;
          if (field === "status") status = value;
          if (field === "detail") detail = value;
          return this;
        },
        select() { return this; },
        async maybeSingle() {
          if (query === "insert") {
            if (occupied.has(slot)) return { data: null, error: { code: "23505" } };
            const id = `record-${++next}`;
            occupied.set(slot, { status: "claimed", detail: null });
            return { data: { id }, error: null };
          }
          if (query === "update" && status === "skipped" && detail === "no_sourced_product_candidate" &&
            occupied.get(slot)?.status === "skipped" && occupied.get(slot)?.detail === detail) {
            occupied.set(slot, { status: "claimed", detail: null });
            return { data: { id: `reclaimed-${slot}` }, error: null };
          }
          return { data: null, error: null };
        },
      };
    }
    const db = { from: () => chain() } as any;
    const claims = await Promise.all(Array.from({ length: 12 }, () =>
      claimDailyArticleSlot(db, "product", "2026-11-10", 10)));
    expect(claims.filter(Boolean)).toHaveLength(10);
    expect(new Set(claims.filter(Boolean).map((c) => c!.slot)).size).toBe(10);
    expect(claims.filter((c) => c === null)).toHaveLength(2);
    // The provider already generated the guide, even though quality blocked
    // publication. This attempt consumed budget and MUST NOT be recycled.
    occupied.set(3, { status: "skipped", detail: '{"slug":"futsal-example","published":false,"blocked":["no_actionable_original_examples"]}' });
    expect(await claimDailyArticleSlot(db, "product", "2026-11-10", 10)).toBeNull();
    // Explicit legacy pre-provider source scan is the ONLY recoverable receipt.
    occupied.set(3, { status: "skipped", detail: "no_sourced_product_candidate" });
    const reclaimed = await claimDailyArticleSlot(db, "product", "2026-11-10", 10);
    expect(reclaimed?.slot).toBe(3);
    expect(await claimDailyArticleSlot(db, "product", "2026-11-10", 10)).toBeNull();
  });

  it("registers only a verified-admin digest, stores hashed receipts and never logs personal source data", () => {
    const weekly = readFileSync(resolve(__dirname, "../lib/article-agent-weekly.server.ts"), "utf8");
    const memory = readFileSync(resolve(__dirname, "../lib/article-agent-memory.server.ts"), "utf8");
    const registry = readFileSync(resolve(__dirname, "../lib/email-templates/registry.ts"), "utf8");
    const router = readFileSync(resolve(__dirname, "../lib/email/router.ts"), "utf8");
    const migration = readFileSync(resolve(__dirname, "../../supabase/migrations/20261110043500_article_agent_memory_and_slots.sql"), "utf8");
    expect(weekly).toContain('.in("role", ["admin", "super_admin"])');
    expect(weekly).toContain("email_confirmed_at");
    expect(weekly).toContain("sha256Hex(email)");
    expect(weekly).toContain("idempotencyKey:");
    expect(weekly).toContain("article-agent-weekly");
    expect(registry).toContain('"article-agent-weekly": articleAgentWeeklyTemplate');
    expect(router).toContain('"article-agent-weekly"');
    expect(memory).toContain("topic_key");
    expect(migration).toContain("UNIQUE (run_day,kind,slot)");
    expect(migration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(migration).not.toMatch(/\b(?:TRUNCATE|DELETE FROM)\s+public\.(?:articles|sessions|payments)\b/i);
  });
});
