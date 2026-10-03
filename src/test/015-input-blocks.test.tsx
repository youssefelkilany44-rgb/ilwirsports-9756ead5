/**
 * Spec 015 T041 / FR-A05 — generic custom input blocks for any product.
 *
 * The pipeline is slug-agnostic end to end: the admin editor, the draft
 * save/publish fns, the PDP renderer and the quote validator all work off
 * the published config, never the product slug. The ONE slug-coupled branch
 * left is intentional and locked: the jersey preset must keep its exact
 * shape (OBSIDIAN_INPUT_PRESET + assertObsidianProductInput on the published
 * rev). These tests pin both halves: generic freedom for every other
 * product, and the jersey lock that must never drift.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  OBSIDIAN_INPUT_PRESET,
  assertObsidianProductInput,
  canonicalizeProductInputs,
  parseProductInputDraft,
  parsePublishedProductInput,
} from "@/lib/product-personalization";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const EDITOR = read("src/routes/admin.store.products/-product-input-editor.tsx");
const DIALOG = read("src/routes/admin.store.products/-product-dialog.tsx");
const ADMIN = read("src/lib/admin.functions.ts");
const PDP = read("src/components/store/ProductDetail.tsx");

// Draft shape (no revision) vs published shape (uuid revision): the quote
// path only ever reads published configs.
const FIELDS = [
    {
      id: "size_note",
      type: "text",
      label: { en: "Size note" },
      order: 0,
      required: false,
      minLength: 0,
      maxLength: 40,
      characterSet: "ascii_printable",
      normalize: "none",
    },
    {
      id: "gift_wrap",
      type: "choice",
      label: { en: "Gift wrap" },
      order: 1,
      required: true,
      options: [
        { id: "no", label: { en: "No" } },
        { id: "yes", label: { en: "Yes" } },
      ],
    },
    {
      id: "wrap_color",
      type: "text",
      label: { en: "Wrap color" },
      order: 2,
      required: true,
      minLength: 1,
      maxLength: 20,
      characterSet: "ascii_printable",
      normalize: "none",
      when: { fieldId: "gift_wrap", values: ["yes"] },
    },
    {
      id: "quantity_digits",
      type: "digit_text",
      label: { en: "Quantity digits" },
      order: 3,
      required: false,
      maxLength: 2,
      minValue: 0,
      maxValue: 99,
    },
  ] as const;
const DRAFT_CONFIG = { version: 1, enabled: true, fields: [...FIELDS] };
const PUBLISHED_CONFIG = {
  ...DRAFT_CONFIG,
  revision: "11111111-2222-4333-8444-555555555555",
};

describe("T041 generic blocks validate end to end (text/choice/conditional/digit)", () => {
  it("parses a non-jersey draft config with all four block kinds", () => {
    const parsed = parseProductInputDraft(DRAFT_CONFIG);
    expect(parsed.fields.map((f) => f.type)).toEqual(["text", "choice", "text", "digit_text"]);
  });

  it("enforces conditional display: hidden fields must stay empty, shown fields validate", () => {
    // gift_wrap = no → wrap_color inactive: a value is refused.
    expect(() =>
      canonicalizeProductInputs(PUBLISHED_CONFIG, { gift_wrap: "no", wrap_color: "red" }),
    ).toThrow(/Inactive product field: wrap_color/);
    // gift_wrap = yes → wrap_color required and validated.
    expect(() =>
      canonicalizeProductInputs(PUBLISHED_CONFIG, { gift_wrap: "yes", wrap_color: "" }),
    ).toThrow(/Wrap color is required/);
    const ok = canonicalizeProductInputs(PUBLISHED_CONFIG, {
      gift_wrap: "yes",
      wrap_color: "red",
      quantity_digits: "3",
    });
    expect(ok).toEqual({ gift_wrap: "yes", wrap_color: "red", quantity_digits: "3" });
  });

  it("rejects unknown fields and bad choices without knowing any slug", () => {
    expect(() => canonicalizeProductInputs(PUBLISHED_CONFIG, { hacker: "x" })).toThrow(
      /Unknown product field: hacker/,
    );
    expect(() => canonicalizeProductInputs(PUBLISHED_CONFIG, { gift_wrap: "maybe" })).toThrow(
      /Invalid Gift wrap/,
    );
  });

  it("round-trips through the published-input parser the quote path uses", () => {
    const published = parsePublishedProductInput(PUBLISHED_CONFIG);
    expect(published.enabled).toBe(true);
    expect(published.fields).toHaveLength(4);
    expect(published.revision).toBe("11111111-2222-4333-8444-555555555555");
  });
});

describe("T041 jersey preset stays locked", () => {
  it("keeps the exact 3-field obsidian shape", () => {
    expect(OBSIDIAN_INPUT_PRESET.fields.map((f) => f.id)).toEqual([
      "personalization_mode",
      "printed_name",
      "player_number",
    ]);
    expect(OBSIDIAN_INPUT_PRESET.fields.map((f) => f.type)).toEqual([
      "choice",
      "text",
      "digit_text",
    ]);
  });

  it("assertObsidianProductInput accepts the preset and refuses drift", () => {
    expect(() => assertObsidianProductInput(OBSIDIAN_INPUT_PRESET)).not.toThrow();
    const drifted = {
      ...OBSIDIAN_INPUT_PRESET,
      fields: [...OBSIDIAN_INPUT_PRESET.fields, FIELDS[0]],
    };
    expect(() => assertObsidianProductInput(drifted)).toThrow();
  });

  it("server save/publish lock the assert to the jersey slug only", () => {
    const save = ADMIN.slice(ADMIN.indexOf("export const saveStoreProductInputDraft"));
    expect(save).toContain('product.slug === "ilwir-obsidian-energy"');
    expect(save).toContain("assertObsidianProductInput(data.draft)");
    expect(save).toContain("parseProductInputDraft(data.draft)");
    const publish = ADMIN.slice(ADMIN.indexOf("export const publishStoreProductInputDraft"));
    expect(publish).toContain('product.slug === "ilwir-obsidian-energy"');
    // Published rev is immutable: stale revisions cannot publish.
    expect(publish).toContain("Product input draft changed; reload before publishing");
  });

  it("editor locks preset controls to the jersey slug, frees everything else", () => {
    expect(EDITOR).toContain('slug === "ilwir-obsidian-energy"');
    // Non-jersey products get the full generic surface: add-field, remove,
    // per-type editors, and show-when conditions.
    expect(EDITOR).toContain("Add field");
    expect(EDITOR).toContain("Show when");
    expect(EDITOR).toContain("Choice");
  });
});

describe("T041 generic exposure — no slug gates on the shared path", () => {
  it("dialog mounts the editor for every product (slug only selects the lock)", () => {
    expect(DIALOG).toContain("<ProductInputEditor");
    expect(DIALOG).toContain("slug={v.slug}");
  });

  it("no input pipeline file keys behavior off a slug except the jersey lock", () => {
    for (const [file, src] of [
      ["personalization", read("src/lib/product-personalization.ts")],
      ["pdp", PDP],
      ["quote", read("src/lib/commerce-quote.server.ts")],
    ] as const) {
      const hits = src.match(/ilwir-obsidian-energy/g) ?? [];
      expect(hits.length, file).toBeLessThanOrEqual(file === "personalization" ? 3 : 0);
    }
  });

  it("PDP detects the jersey preset by config shape, never by slug", () => {
    expect(PDP).toContain('field.id === "personalization_mode"');
    expect(PDP).not.toContain("ilwir-obsidian-energy");
  });
});
