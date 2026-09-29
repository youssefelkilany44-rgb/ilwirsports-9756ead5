import { describe, expect, it } from "vitest";
import {
  OBSIDIAN_INPUT_PRESET,
  assertObsidianProductInput,
  buildProductCustomization,
  canonicalizeProductInputs,
  parseProductInputDraft,
} from "@/lib/product-personalization";

const published = { ...OBSIDIAN_INPUT_PRESET, revision: "b7c1737c-de21-4f24-8617-069adac2a002" };

describe("merchant product input contract", () => {
  it("accepts the complete included-price Obsidian configuration", () => {
    expect(assertObsidianProductInput(OBSIDIAN_INPUT_PRESET)).toEqual(OBSIDIAN_INPUT_PRESET);
  });

  it("rejects executable, duplicate, cyclic and relaxed manufacturing fields", () => {
    expect(() => parseProductInputDraft({ ...OBSIDIAN_INPUT_PRESET, script: "alert(1)" })).toThrow();
    expect(() => parseProductInputDraft({
      ...OBSIDIAN_INPUT_PRESET,
      fields: [...OBSIDIAN_INPUT_PRESET.fields, OBSIDIAN_INPUT_PRESET.fields[1]],
    })).toThrow();
    expect(() => parseProductInputDraft({
      ...OBSIDIAN_INPUT_PRESET,
      fields: OBSIDIAN_INPUT_PRESET.fields.map((field) =>
        field.id === "printed_name" ? { ...field, maxLength: 80 } : field),
    })).toThrow();
    expect(() => parseProductInputDraft({
      ...OBSIDIAN_INPUT_PRESET,
      fields: OBSIDIAN_INPUT_PRESET.fields.map((field) =>
        field.id === "printed_name" ? { ...field, when: { fieldId: "printed_name", values: ["x"] } } : field),
    })).toThrow();
    expect(() => parseProductInputDraft({
      ...OBSIDIAN_INPUT_PRESET,
      fields: OBSIDIAN_INPUT_PRESET.fields.map((field) =>
        field.id === "printed_name" ? { ...field, order: 0 } : field),
    })).toThrow();
  });

  it("does not allow dropping a required mode or enabling name on Standard", () => {
    const fields = OBSIDIAN_INPUT_PRESET.fields;
    expect(() => assertObsidianProductInput({ ...OBSIDIAN_INPUT_PRESET, fields: fields.slice(1) })).toThrow();
    expect(() => assertObsidianProductInput({
      ...OBSIDIAN_INPUT_PRESET,
      fields: fields.map((field) => field.id === "printed_name" ? { ...field, when: undefined } : field),
    })).toThrow();
    expect(() => assertObsidianProductInput({
      ...OBSIDIAN_INPUT_PRESET,
      fields: fields.map((field) => field.id === "player_number" ? { ...field, minValue: 1 } : field),
    })).toThrow();
  });

  it("allows an explicit disabled recovery revision without relaxing the enabled offer", () => {
    expect(assertObsidianProductInput({ ...OBSIDIAN_INPUT_PRESET, enabled: false }).enabled).toBe(false);
    expect(() => assertObsidianProductInput({ version: 1, enabled: true, fields: [] })).toThrow();
  });
});

describe("customer print canonicalization", () => {
  it("derives stable distinct line identities from authoritative configuration", async () => {
    const variant = "11111111-1111-1111-1111-111111111111";
    const yusuf = await buildProductCustomization(published, {
      personalization_mode: "name_number", printed_name: "yusuf", player_number: "07",
    }, variant);
    const same = await buildProductCustomization(published, {
      player_number: "07", printed_name: "YUSUF", personalization_mode: "name_number",
    }, variant);
    const ali = await buildProductCustomization(published, {
      personalization_mode: "name_number", printed_name: "ALI", player_number: "10",
    }, variant);
    expect(yusuf?.line_key).toBe(same?.line_key);
    expect(yusuf?.line_key).not.toBe(ali?.line_key);
    expect(yusuf?.customization.values.player_number).toBe("07");
    expect(yusuf?.customization.display.find((field) => field.id === "personalization_mode")?.value)
      .toBe("Name + number");
    await expect(buildProductCustomization(null, { printed_name: "ALI" }, variant)).rejects.toThrow();
  });

  it("keeps Standard empty and rejects hidden fields", () => {
    expect(canonicalizeProductInputs(published, { personalization_mode: "standard" }))
      .toEqual({ personalization_mode: "standard" });
    expect(() => canonicalizeProductInputs(published, {
      personalization_mode: "standard", player_number: "07",
    })).toThrow(/Inactive/);
  });

  it("preserves each number's intended digit text", () => {
    for (const number of ["0", "00", "7", "07", "99"]) {
      expect(canonicalizeProductInputs(published, {
        personalization_mode: "number_only", player_number: number,
      }).player_number).toBe(number);
    }
    expect(canonicalizeProductInputs(published, {
      personalization_mode: "name_number", printed_name: " yusuf ", player_number: "07",
    })).toEqual({ personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" });
  });

  it("enforces conditional required fields without accepting a shipping name", () => {
    expect(() => canonicalizeProductInputs(published, { personalization_mode: "number_only" }))
      .toThrow(/Player number is required/);
    expect(() => canonicalizeProductInputs(published, {
      personalization_mode: "name_number", player_number: "7",
    })).toThrow(/Printed player name is required/);
    expect(() => canonicalizeProductInputs(published, {
      personalization_mode: "name_number", printed_name: "ALI", player_number: "10", full_name: "ALI",
    })).toThrow(/Unknown/);
  });

  it("rejects unsupported names and invalid digit formats rather than silently coercing", () => {
    for (const name of [
      "ABCDEFGHIJKLM", "-----", "\u0623\u062d\u0645\u062f", "Jos\u00e9", "Stra\u00dfe", "\u0131", "\u212a", "A<script>", "A\nB",
    ]) {
      expect(() => canonicalizeProductInputs(published, {
        personalization_mode: "name_number", printed_name: name, player_number: "07",
      }), name).toThrow();
    }
    for (const number of ["100", "-1", "1.5", "1e1", "\u0660\u0667", " 07", "07 "]) {
      expect(() => canonicalizeProductInputs(published, {
        personalization_mode: "number_only", player_number: number,
      }), number).toThrow();
    }
  });

  it.each(["\nALI", "ALI\n", "\tALI", "ALI\t", "\u00a0ALI", "ALI\u00a0"])(
    "rejects unsupported whitespace in printed names: %j",
    (printed_name) => {
      expect(() => canonicalizeProductInputs(published, {
        personalization_mode: "name_number", printed_name, player_number: "07",
      })).toThrow(/English letters/);
    },
  );

  it("rejects stale, malformed and disabled input rather than guessing defaults", () => {
    expect(() => canonicalizeProductInputs({ ...published, revision: "invalid" }, {
      personalization_mode: "standard",
    })).toThrow();
    expect(() => canonicalizeProductInputs(published, null)).toThrow();
    expect(() => canonicalizeProductInputs({ ...published, enabled: false }, {
      personalization_mode: "standard",
    })).toThrow();
  });
});

describe("STORE-04: shared canonicalizer normalizes typographic apostrophes", () => {
  it.each(["O\u2019NEIL", "O\u2018NEIL", "O\u02BCNEIL", "o\u2019neil"])("accepts %s as O'NEIL", (name) => {
    expect(canonicalizeProductInputs(published, {
      personalization_mode: "name_number", printed_name: name, player_number: "07",
    })).toEqual({ personalization_mode: "name_number", printed_name: "O'NEIL", player_number: "07" });
  });

  it("still rejects over-length names and 3-digit numbers (no truncation)", () => {
    expect(() => canonicalizeProductInputs(published, {
      personalization_mode: "name_number", printed_name: "MUHAMMADYUSUF", player_number: "07",
    })).toThrow(/1-12 characters/);
    expect(() => canonicalizeProductInputs(published, {
      personalization_mode: "number_only", player_number: "107",
    })).toThrow();
    expect(canonicalizeProductInputs(published, { personalization_mode: "number_only", player_number: "00" }))
      .toEqual({ personalization_mode: "number_only", player_number: "00" });
  });
});
