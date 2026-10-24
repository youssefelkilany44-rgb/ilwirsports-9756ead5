/**
 * 022 / C2-09 — the migration probe extracts the right durable objects from real
 * migrations, and its SQL is SELECT-only.
 *
 * The probe script is `scripts/migration-probe.mjs`. These tests read three real
 * files from supabase/migrations/ and pin what they must yield. They never connect
 * to a database; the coordinator runs the generated SQL on the live DB, read-only.
 *
 * Evidence class: LOCAL_TESTED (extractor only). Live presence is not proven here.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  extractObjects,
  functionIdentityTypes,
  probeSelect,
  windowFiles,
} from "../../scripts/migration-probe.mjs";

const read = (name: string) => readFileSync(`supabase/migrations/${name}`, "utf8");

describe("022 C2-09 migration probe: extraction from real migrations", () => {
  it("stock_reservation: columns, an index, a function signature and a trigger", () => {
    const objects = extractObjects(read("20260821140000_stock_reservation.sql"));
    expect(objects).toContainEqual({ kind: "column", schema: "public", table: "product_variants", name: "reserved" });
    expect(objects).toContainEqual({ kind: "column", schema: "public", table: "orders", name: "reservation_expires_at" });
    expect(objects).toContainEqual({ kind: "index", schema: "public", name: "idx_orders_pending_reservation_expiry" });
    expect(objects).toContainEqual({ kind: "function", schema: "public", name: "reserve_order_stock", args: ["uuid"] });
    expect(objects).toContainEqual({ kind: "trigger", name: "trg_orders_release_reservation" });
  });

  it("admin_order_management: a table, two quoted policies and an index", () => {
    const objects = extractObjects(read("20260820000000_admin_order_management.sql"));
    expect(objects).toContainEqual({ kind: "table", schema: "public", name: "order_notes" });
    expect(objects).toContainEqual({ kind: "policy", schema: "public", name: "order notes admin all", table: "order_notes" });
    expect(objects).toContainEqual({ kind: "policy", schema: "public", name: "order notes customer read own", table: "order_notes" });
    expect(objects).toContainEqual({ kind: "index", schema: "public", name: "idx_order_notes_order_id" });
  });

  it("season_close_cron: the pg_cron job name, read across the SELECT cron.schedule( line break", () => {
    const objects = extractObjects(read("20260904030300_season_close_cron.sql"));
    expect(objects).toContainEqual({ kind: "cron_job", name: "season-close-daily" });
  });

  it("join_session: a function with a named uuid argument yields the bare type (name dropped)", () => {
    const objects = extractObjects(read("20260810153000_live_join_and_session_slug.sql"));
    const fn = objects.find((o) => o.kind === "function" && o.name === "join_session");
    expect(fn).toBeDefined();
    expect(fn?.args).toEqual(["uuid"]);
  });
});

describe("022 C2-09 migration probe: argument types and SQL shape", () => {
  it("keeps only the types of IN arguments, drops names, defaults and OUT parameters", () => {
    expect(functionIdentityTypes("_id uuid, _note text DEFAULT 'x', OUT _ok boolean")).toEqual(["uuid", "text"]);
    expect(functionIdentityTypes("p_at timestamp with time zone")).toEqual(["timestamp with time zone"]);
    expect(functionIdentityTypes("varchar(255)")).toEqual(["varchar"]);
  });

  it("returns null for a non-builtin type so the probe falls back to the function name", () => {
    expect(functionIdentityTypes("_status public.participant_status")).toBeNull();
  });

  it("every generated probe row is a SELECT with a boolean presence expression and no DDL or DML", () => {
    const objects = extractObjects(read("20260821140000_stock_reservation.sql"));
    for (const obj of objects) {
      const sql = probeSelect("20260821140000_stock_reservation.sql", obj);
      expect(sql).toMatch(/^SELECT /);
      expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE)\b/i);
    }
  });

  it("escapes a single quote in an enum label rather than breaking the statement", () => {
    const sql = probeSelect("f.sql", { kind: "enum_value", schema: "public", name: "t", label: "o'brien" });
    expect(sql).toContain("'o''brien'");
  });

  it("the window is the first 122 list lines, dated 20260801 through 20261011", () => {
    const list = Array.from({ length: 130 }, (_v, i) => `2026${String(8 + Math.floor(i / 60)).padStart(2, "0")}0${(i % 9) + 1}000000_x${i}.sql`).join("\n");
    const files = windowFiles(list);
    expect(files.length).toBeLessThanOrEqual(122);
    expect(files.every((f) => f.slice(0, 8) >= "20260801" && f.slice(0, 8) <= "20261011")).toBe(true);
  });
});
