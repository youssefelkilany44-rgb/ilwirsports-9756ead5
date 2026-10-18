// 021 T033 / FR-018, FR-042 — every journey adapter names an explicit column list and can never
// carry a contact column. Worship rows are dropped even though they live in a shared table.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  JOURNEY_ADAPTERS,
  JOURNEY_SOURCES,
  JOURNEY_USER_COLUMN,
  journeyEventAllowed,
  type JourneyEvent,
} from "@/lib/admin-user-journey.functions";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
const SRC = read("src/lib/admin-user-journey.functions.ts");

const FORBIDDEN = ["email", "phone", "address", "dob", "qr_token", "receipt_url", "body", "payload"];

describe("021 T033 journey provenance", () => {
  it("every declared source has an adapter", () => {
    const covered = new Set(JOURNEY_ADAPTERS.map((a) => a.source));
    for (const source of JOURNEY_SOURCES) expect(covered.has(source), source).toBe(true);
  });

  it("no adapter selects a contact, secret or body column", () => {
    for (const adapter of JOURNEY_ADAPTERS) {
      const cols = adapter.columns.toLowerCase();
      for (const bad of FORBIDDEN) {
        expect(cols.split(",").map((c) => c.trim()), `${adapter.source}.${bad}`).not.toContain(bad);
      }
    }
  });

  it("every adapter selects an explicit column list, never a wildcard", () => {
    for (const adapter of JOURNEY_ADAPTERS) {
      expect(adapter.columns, adapter.source).not.toContain("*");
      expect(adapter.columns.split(",").length, adapter.source).toBeGreaterThan(1);
    }
  });

  it("every adapter produces a non-PII label and a deep link", () => {
    // A row with every column present as a harmless string; timestamps stay null (OD-7).
    const TS = new Set(["created_at", "joined_at", "provider_time", "suspended_at", "onboarded_at"]);
    const row = new Proxy({} as Record<string, unknown>, {
      get: (_t, key) => (TS.has(String(key)) ? null : "x"),
    });
    for (const adapter of JOURNEY_ADAPTERS) {
      const event = adapter.toEvent(row);
      expect(event.ref_table, adapter.source).toBeTruthy();
      expect(event.ref_id, adapter.source).toBeDefined();
      expect(event.label.toLowerCase(), adapter.source).not.toMatch(/@|\+60|password/);
    }
  });

  it("a worship analytics row is dropped; a sports row is kept", () => {
    const ev = (label: string): JourneyEvent => ({
      occurred_at: null,
      source: "analytics_page",
      id: "1",
      kind: "page_view",
      label,
      ref_table: "analytics_events",
      ref_id: "1",
      actor: { id: null, display_name: null },
    });
    expect(journeyEventAllowed(ev("Viewed /deen"))).toBe(false);
    expect(journeyEventAllowed(ev("Viewed /ar/deen/quran"))).toBe(false);
    expect(journeyEventAllowed(ev("Viewed /settings/barakah"))).toBe(false);
    expect(journeyEventAllowed(ev("Viewed /sessions/abc"))).toBe(true);
    expect(journeyEventAllowed(ev("Viewed /store"))).toBe(true);
  });

  it("the read is admin-gated before any adapter runs", () => {
    const gate = SRC.indexOf("await assertAdmin(callerId)");
    const firstAdapterRead = SRC.indexOf(".select(adapter.columns)");
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(firstAdapterRead);
  });
});

// 021 T073 — the defect this suite missed the first time: every adapter was filtered by `user_id`,
// which `profiles` (id) and `sessions` (host_id) do not have, so three sources always failed.
describe("021 T073 journey user column exists on every table", () => {
  /** Column names of one table, read from the generated types so a rename fails here. */
  function columnsOf(table: string): string[] {
    const types = read("src/integrations/supabase/types.ts");
    const start = types.indexOf(`      ${table}: {`);
    expect(start, table).toBeGreaterThan(-1);
    const rest = types.slice(start + 10);
    const next = rest.search(/\n      [a-z_]+: \{/);
    const block = next === -1 ? rest : rest.slice(0, next);
    return [...block.matchAll(/^ {10}([a-z_]+):/gm)].map((m) => m[1]);
  }

  it("covers every declared source", () => {
    for (const source of JOURNEY_SOURCES) expect(JOURNEY_USER_COLUMN[source], source).toBeTruthy();
  });

  it("each adapter filters by a column that actually exists on its table", () => {
    for (const adapter of JOURNEY_ADAPTERS) {
      const column = JOURNEY_USER_COLUMN[adapter.source];
      expect(columnsOf(adapter.table), `${adapter.source} -> ${adapter.table}.${column}`).toContain(column);
    }
  });

  it("uses the owning key where the table has no user_id", () => {
    expect(JOURNEY_USER_COLUMN.profile).toBe("id");
    expect(JOURNEY_USER_COLUMN.onboarding).toBe("id");
    expect(JOURNEY_USER_COLUMN.session_host).toBe("host_id");
    expect(JOURNEY_USER_COLUMN.report).toBe("reporter_id");
  });

  it("the handler no longer hardcodes a single user column", () => {
    expect(SRC).toContain("JOURNEY_USER_COLUMN[adapter.source]");
    expect(SRC).not.toContain('adapter.source === "report" ? "reporter_id" : "user_id"');
  });
});
