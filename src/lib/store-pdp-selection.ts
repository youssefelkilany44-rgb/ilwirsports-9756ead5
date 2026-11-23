/** UI guidance only: canonical product validator and server quote own purchasing. */
export type ProductSelectionAttention =
  | "size" | "printing" | "name" | "number" | "details" | "quote" | null;

export function productSelectionAttention(input: {
  variantCount: number;
  variantId: string | null;
  kitEnabled: boolean;
  hasPrintingMode: boolean;
  values: Readonly<Record<string, string>>;
  inputsValid: boolean;
  quoteFailed: boolean;
}): ProductSelectionAttention {
  if (input.variantCount > 1 && !input.variantId) return "size";
  if (!input.kitEnabled) return null;
  if (!input.inputsValid) {
    if (!input.hasPrintingMode) return "details";
    const mode = input.values.personalization_mode ?? "";
    if (!mode) return "printing";
    if (mode === "name_number" && !(input.values.printed_name ?? "").trim()) return "name";
    if ((mode === "number_only" || mode === "name_number") && !(input.values.player_number ?? "").trim())
      return "number";
    return "details";
  }
  if (input.quoteFailed) return "quote";
  return null;
}
