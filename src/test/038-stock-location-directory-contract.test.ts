import { describe, expect, it } from "vitest";
import {
  stockLocationCodeSchema,
  stockLocationNameSchema,
  stockLocationVersionSchema,
  stockLocationManageInputSchema,
  stockLocationListInputSchema,
  stockLocationListResultSchema,
  stockLocationConfirmResultSchema,
} from "@/lib/store/stock-location-contract";

const id = "22222222-2222-4222-8222-222222222222";
const otherId = "33333333-3333-4333-8333-333333333333";
const row = {
  id,
  code: "kl-room",
  name: "Kuala Lumpur room",
  is_active: true,
  version: "1",
  created_at: "2026-11-25T02:00:00+00:00",
  updated_at: "2026-11-25T02:00:00+00:00",
};

describe("stock-location canonical directory contract", () => {
  it("preserves valid Unicode name bytes and counts Unicode characters, not UTF-16 units", () => {
    for (const name of [
      "Kuala  Lumpur",
      "مخزن الفريق",
      "e\u0301quipe",
      "équipe",
      "🏟️".repeat(60),
      "😀".repeat(120),
    ]) {
      expect(stockLocationNameSchema.parse(name)).toBe(name);
    }
    expect(stockLocationNameSchema.safeParse("😀".repeat(121)).success).toBe(false);
    expect(stockLocationNameSchema.parse("e\u0301quipe")).not.toBe("équipe");
  });

  it.each([
    "",
    " room",
    "room ",
    "\u00a0room",
    "room\ufeff",
    "room\u0000",
    "ro\u0009om",
    "room\u0085",
    "room\u2028side",
    "room\u2029side",
    "\ud800",
    "\udc00",
  ])("refuses noncanonical name %# without trimming it into a different approval", (name) =>
    expect(stockLocationNameSchema.safeParse(name).success).toBe(false),
  );

  it.each(["KL-room", " kl-room", "kl room", "é-room", "_room", "-room", "a".repeat(33)])(
    "refuses noncanonical immutable code %#",
    (code) => expect(stockLocationCodeSchema.safeParse(code).success).toBe(false),
  );

  it("accepts exact bigint versions beyond Number precision and refuses invalid or exhausted encodings", () => {
    expect(stockLocationVersionSchema.parse("9007199254740993")).toBe("9007199254740993");
    expect(stockLocationVersionSchema.parse("9223372036854775807")).toBe("9223372036854775807");
    for (const value of [0, 1, "0", "01", "-1", "1.0", "1e3", "9223372036854775808", "invalid"]) {
      expect(stockLocationVersionSchema.safeParse(value).success).toBe(false);
    }
  });

  it("requires exact preview/confirm shapes and excludes caller-selected authority or inventory effects", () => {
    const preview = {
      mode: "preview",
      request: { operation: "create", code: "kl-room", name: "Kuala Lumpur room" },
    };
    expect(stockLocationManageInputSchema.parse(preview)).toEqual(preview);
    for (const input of [
      { ...preview, actor_id: id },
      { ...preview, tool: "store_adjust_inventory" },
      { ...preview, operation_key: "a".repeat(64) },
      { ...preview, confirmation_token: "old-proof" },
      { ...preview, request: { ...preview.request, expected: null } },
      { ...preview, request: { ...preview.request, stock: 10 } },
      { mode: "confirm", request: { ...preview.request, expected: null } },
      {
        mode: "confirm",
        request: {
          operation: "edit",
          location_id: id,
          name: "New name",
          expected: { ...row, id: otherId },
        },
        confirmation_token: "proof",
      },
      {
        mode: "preview",
        request: { operation: "edit", location_id: id, code: "replacement-code", name: "New name" },
      },
      { mode: "preview", request: { operation: "delete", location_id: id } },
    ])
      expect(stockLocationManageInputSchema.safeParse(input).success).toBe(false);
  });

  it("defaults bounded listing and validates actual empty versus incomplete pages", () => {
    expect(stockLocationListInputSchema.parse({})).toEqual({ include_inactive: false, limit: 50 });
    for (const input of [
      { actor_id: id },
      { limit: 0 },
      { limit: 101 },
      { limit: "50" },
      { include_inactive: null },
      { cursor: id.toUpperCase().replace("22222222", "ABCDEF12") },
    ]) {
      expect(stockLocationListInputSchema.safeParse(input).success).toBe(false);
    }
    const empty = {
      schema_version: 1,
      coverage: "location_directory_only",
      items: [],
      complete: true,
      next_cursor: null,
    };
    expect(stockLocationListResultSchema.parse(empty)).toEqual(empty);
    for (const value of [
      { ...empty, complete: false },
      { ...empty, next_cursor: id },
      { ...empty, stock: 0 },
      { ...empty, items: [row, row] },
      { ...empty, items: [{ ...row, id: otherId, code: "other-room" }, row] },
      { ...empty, items: [row, { ...row, id: otherId }] },
      { ...empty, items: [{ ...row, allocated: 0 }] },
      { ...empty, items: [row], complete: false, next_cursor: otherId },
    ])
      expect(stockLocationListResultSchema.safeParse(value).success).toBe(false);
  });

  it("requires opposite fresh/replay flags and strict private-receipt metadata", () => {
    const receipt = {
      receipt_id: otherId,
      actor_id: id,
      operation_key: "a".repeat(64),
      location_id: id,
      request: { operation: "create", code: row.code, name: row.name, expected: null },
      before: null,
      after: row,
      recorded_at: row.updated_at,
    };
    expect(
      stockLocationConfirmResultSchema.safeParse({
        schema_version: 1,
        changed: true,
        already_applied: false,
        receipt,
      }).success,
    ).toBe(true);
    for (const value of [
      { schema_version: 1, changed: true, already_applied: true, receipt },
      { schema_version: 1, changed: false, already_applied: false, receipt },
      {
        schema_version: 1,
        changed: true,
        already_applied: false,
        receipt: { ...receipt, audit_id: otherId },
      },
      {
        schema_version: 1,
        changed: true,
        already_applied: false,
        receipt: { ...receipt, after: { ...row, version: 1 } },
      },
    ])
      expect(stockLocationConfirmResultSchema.safeParse(value).success).toBe(false);
  });
});
