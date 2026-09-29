import { z } from "zod";

const fieldId = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const plainText = (max: number) =>
  z.string().min(1).max(max).refine((value) => !/[<>\u0000-\u001f\u007f]/.test(value), {
    message: "Only plain text is allowed",
  });

const localizedText = z
  .object({ en: plainText(80), ar: plainText(80).optional() })
  .strict();
const condition = z
  .object({ fieldId, values: z.array(fieldId).min(1).max(8) })
  .strict();
const commonField = {
  id: fieldId,
  label: localizedText,
  help: localizedText.optional(),
  order: z.number().int().min(0).max(99),
  required: z.boolean(),
  when: condition.optional(),
};
const choiceField = z
  .object({
    ...commonField,
    type: z.literal("choice"),
    options: z
      .array(z.object({ id: fieldId, label: localizedText }).strict())
      .min(2)
      .max(8),
  })
  .strict();
const textField = z
  .object({
    ...commonField,
    type: z.literal("text"),
    minLength: z.number().int().min(0).max(80),
    maxLength: z.number().int().min(1).max(80),
    characterSet: z.enum(["ascii_print_name", "ascii_printable"]),
    normalize: z.enum(["uppercase", "none"]),
  })
  .strict();
const digitField = z
  .object({
    ...commonField,
    type: z.literal("digit_text"),
    maxLength: z.number().int().min(1).max(4),
    minValue: z.number().int().min(0).max(9999),
    maxValue: z.number().int().min(0).max(9999),
  })
  .strict();

const productInputBaseSchema = z
  .object({
    version: z.literal(1),
    enabled: z.boolean(),
    fields: z.array(z.discriminatedUnion("type", [choiceField, textField, digitField])).max(8),
  })
  .strict();

function validateConfiguration(
  { enabled, fields }: z.infer<typeof productInputBaseSchema>,
  ctx: z.RefinementCtx,
) {
    if (enabled && fields.length === 0) {
      ctx.addIssue({ code: "custom", message: "Enabled input configuration needs fields" });
    }
    const seen = new Set<string>();
    const earlierChoices = new Map<string, { options: Set<string>; order: number }>();
    const displayOrders = new Set<number>();
    for (const [index, field] of fields.entries()) {
      if (seen.has(field.id)) {
        ctx.addIssue({ code: "custom", path: ["fields", index, "id"], message: "Duplicate field" });
      }
      seen.add(field.id);
      if (displayOrders.has(field.order)) {
        ctx.addIssue({ code: "custom", path: ["fields", index, "order"], message: "Duplicate display order" });
      }
      displayOrders.add(field.order);
      if (field.when) {
        const parent = earlierChoices.get(field.when.fieldId);
        if (!parent || parent.order >= field.order || field.when.values.some((value) => !parent.options.has(value))) {
          ctx.addIssue({
            code: "custom",
            path: ["fields", index, "when"],
            message: "Condition must refer to an earlier choice and its options",
          });
        }
      }
      if (field.type === "choice") {
        const options = field.options.map((option) => option.id);
        if (new Set(options).size !== options.length) {
          ctx.addIssue({ code: "custom", path: ["fields", index, "options"], message: "Duplicate option" });
        }
        earlierChoices.set(field.id, { options: new Set(options), order: field.order });
      }
      if (field.type === "text" && field.minLength > field.maxLength) {
        ctx.addIssue({ code: "custom", path: ["fields", index], message: "Invalid text length" });
      }
      if (field.type === "digit_text" && field.minValue > field.maxValue) {
        ctx.addIssue({ code: "custom", path: ["fields", index], message: "Invalid number range" });
      }
      if (field.id === "printed_name" &&
        (field.type !== "text" || field.characterSet !== "ascii_print_name" ||
          field.normalize !== "uppercase" || field.maxLength > 12)) {
        ctx.addIssue({ code: "custom", path: ["fields", index], message: "Printed name rules cannot be relaxed" });
      }
      if (field.id === "player_number" &&
        (field.type !== "digit_text" || field.maxLength > 2 || field.maxValue > 99)) {
        ctx.addIssue({ code: "custom", path: ["fields", index], message: "Player number rules cannot be relaxed" });
      }
    }
}

export const productInputDraftSchema = productInputBaseSchema.superRefine(validateConfiguration);

export type ProductInputDraft = z.infer<typeof productInputDraftSchema>;
export type PublishedProductInput = ProductInputDraft & { revision: string };
export type ProductCustomizationSnapshot = {
  schema_version: 1;
  config_revision: string;
  values: Record<string, string>;
  display: Array<{ id: string; label: string; value: string }>;
  restock_policy: "blank_only_v1";
};

export function quoteCustomizationMatches(
  snapshot: Pick<ProductCustomizationSnapshot, "config_revision" | "values"> | null | undefined,
  revision: string,
  values: Record<string, string>,
): boolean {
  if (!snapshot || snapshot.config_revision !== revision) return false;
  return Object.keys(snapshot.values).length === Object.keys(values).length &&
    Object.entries(values).every(([key, value]) => snapshot.values[key] === value);
}

export const publishedProductInputSchema = productInputBaseSchema
  .extend({ revision: z.string().uuid() })
  .superRefine(validateConfiguration);

export function parseProductInputDraft(input: unknown): ProductInputDraft {
  return productInputDraftSchema.parse(input);
}

export function parsePublishedProductInput(input: unknown): PublishedProductInput {
  return publishedProductInputSchema.parse(input);
}

export function assertObsidianProductInput(input: unknown): ProductInputDraft {
  const config = productInputDraftSchema.parse(input);
  if (!config.enabled) return config;
  const byId = new Map(config.fields.map((field) => [field.id, field]));
  const mode = byId.get("personalization_mode");
  const name = byId.get("printed_name");
  const number = byId.get("player_number");
  if (config.fields.length !== 3 || mode?.type !== "choice" ||
      name?.type !== "text" || number?.type !== "digit_text") {
    throw new Error("Obsidian requires mode, printed name and player number fields");
  }
  if (
    mode.required !== true || mode.when ||
    mode.options.map((option) => option.id).join(",") !== "standard,number_only,name_number" ||
    name.required !== true || name.when?.fieldId !== mode.id ||
    name.when.values.join(",") !== "name_number" ||
    number.required !== true || number.minValue !== 0 || number.maxValue !== 99 ||
    number.maxLength !== 2 || number.when?.fieldId !== mode.id ||
    number.when.values.join(",") !== "number_only,name_number"
  ) {
    throw new Error("Obsidian modes and required print fields must match the approved offer");
  }
  return config;
}

export const OBSIDIAN_INPUT_PRESET: ProductInputDraft = {
  version: 1,
  enabled: true,
  fields: [
    {
      id: "personalization_mode", type: "choice", label: { en: "Personalization" },
      order: 0, required: true,
      options: [
        { id: "standard", label: { en: "Standard" } },
        { id: "number_only", label: { en: "Number only" } },
        { id: "name_number", label: { en: "Name + number" } },
      ],
    },
    {
      id: "printed_name", type: "text", label: { en: "Printed player name" },
      help: { en: "12 characters maximum. Printed in uppercase." }, order: 1,
      required: true, when: { fieldId: "personalization_mode", values: ["name_number"] },
      minLength: 1, maxLength: 12, characterSet: "ascii_print_name", normalize: "uppercase",
    },
    {
      id: "player_number", type: "digit_text", label: { en: "Player number" },
      help: { en: "0-99. Leading zeros stay as entered." }, order: 2,
      required: true,
      when: { fieldId: "personalization_mode", values: ["number_only", "name_number"] },
      maxLength: 2, minValue: 0, maxValue: 99,
    },
  ],
};

export function uppercaseAsciiLetters(value: string): string {
  return value.replace(/[a-z]/g, (letter) => letter.toUpperCase());
}

/** Mobile keyboards insert typographic apostrophes (’ ‘ ʼ); print uses ASCII '. */
export function normalizePrintApostrophes(value: string): string {
  return value.replace(/[\u2018\u2019\u02BC]/g, "'");
}

/** Shared client/server normalization for a printed name before validation. */
export function normalizePrintedNameInput(value: string): string {
  return uppercaseAsciiLetters(normalizePrintApostrophes(value));
}

export function canonicalizeProductInputs(configInput: unknown, valuesInput: unknown) {
  const config = publishedProductInputSchema.parse(configInput);
  if (!config.enabled) {
    if (valuesInput != null &&
        (typeof valuesInput !== "object" || Array.isArray(valuesInput) || Object.keys(valuesInput).length > 0)) {
      throw new Error("This product does not accept custom inputs");
    }
    return {} as Record<string, string>;
  }
  if (!valuesInput || typeof valuesInput !== "object" || Array.isArray(valuesInput)) {
    throw new Error("Product inputs are required");
  }
  const submitted = valuesInput as Record<string, unknown>;
  const known = new Set(config.fields.map((field) => field.id));
  for (const id of Object.keys(submitted)) {
    if (!known.has(id)) throw new Error(`Unknown product field: ${id}`);
  }
  const result: Record<string, string> = {};
  for (const field of [...config.fields].sort((a, b) => a.order - b.order)) {
    const active = !field.when || field.when.values.includes(result[field.when.fieldId]);
    const raw = submitted[field.id];
    if (!active) {
      if (raw !== undefined && raw !== "") throw new Error(`Inactive product field: ${field.id}`);
      continue;
    }
    if (raw === undefined || raw === "") {
      if (field.required) throw new Error(`${field.label.en} is required`);
      continue;
    }
    if (typeof raw !== "string") throw new Error(`${field.label.en} must be text`);
    if (field.type === "choice") {
      if (!field.options.some((option) => option.id === raw)) throw new Error(`Invalid ${field.label.en}`);
      result[field.id] = raw;
    } else if (field.type === "text") {
      const isPrintedName = field.characterSet === "ascii_print_name";
      const text = isPrintedName ? normalizePrintApostrophes(raw) : raw;
      if (isPrintedName && !/^[A-Za-z '-]*$/.test(text)) {
        throw new Error(`${field.label.en} accepts English letters, spaces, hyphens and apostrophes only`);
      }
      const trimmed = isPrintedName ? text.replace(/^ +| +$/g, "") : text.trim();
      const value = field.normalize === "uppercase" ? uppercaseAsciiLetters(trimmed) : trimmed;
      if (value.length < field.minLength || value.length > field.maxLength) {
        throw new Error(`${field.label.en} must be ${field.minLength}-${field.maxLength} characters`);
      }
      if (field.characterSet === "ascii_print_name") {
        if (!/^[A-Za-z '-]+$/.test(trimmed) || !/[A-Za-z]/.test(trimmed)) {
          throw new Error(`${field.label.en} accepts English letters, spaces, hyphens and apostrophes only`);
        }
      } else if (!/^[\x20-\x7e]+$/.test(trimmed) || /[<>]/.test(trimmed)) {
        throw new Error(`Invalid ${field.label.en}`);
      }
      result[field.id] = value;
    } else {
      if (!new RegExp(`^[0-9]{1,${field.maxLength}}$`).test(raw)) throw new Error(`Invalid ${field.label.en}`);
      const numeric = Number(raw);
      if (numeric < field.minValue || numeric > field.maxValue) throw new Error(`Invalid ${field.label.en}`);
      result[field.id] = raw;
    }
  }
  return result;
}

/** Only a published contract can create a purchasable customization identity. */
export async function buildProductCustomization(
  configInput: unknown,
  valuesInput: unknown,
  variantId: string,
): Promise<{ line_key: string; customization: ProductCustomizationSnapshot } | null> {
  if (configInput == null) {
    if (valuesInput != null &&
        (typeof valuesInput !== "object" || Array.isArray(valuesInput) || Object.keys(valuesInput).length > 0)) {
      throw new Error("This product does not accept custom inputs");
    }
    return null;
  }
  const config = parsePublishedProductInput(configInput);
  const values = canonicalizeProductInputs(config, valuesInput);
  if (!config.enabled) return null;
  if (!/^[0-9a-f-]{36}$/.test(variantId)) throw new Error("Invalid variant identity");
  const orderedValues = Object.fromEntries(Object.entries(values).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0));
  const snapshot: ProductCustomizationSnapshot = {
    schema_version: 1,
    config_revision: config.revision,
    values: orderedValues,
    display: [...config.fields].sort((a, b) => a.order - b.order)
      .filter((field) => values[field.id] !== undefined)
      .map((field) => ({
        id: field.id,
        label: field.label.en,
        value: field.type === "choice"
          ? field.options.find((option) => option.id === values[field.id])!.label.en
          : values[field.id],
      })),
    restock_policy: "blank_only_v1",
  };
  const pairs = Object.entries(orderedValues).map(([id, value]) => `${id}=${value}`).join("\n");
  const identity = `${variantId}\n${config.revision}\n${pairs}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity));
  const line_key = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { line_key, customization: snapshot };
}
