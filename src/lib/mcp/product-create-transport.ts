import { parseProductCreateInput } from "@/lib/store/product-contract";

/**
 * MCP request correlation is transport metadata, not a merchant product field.
 * Keep the strict catalog product contract as the only product-field validator.
 */
export function parseMcpDraftProductContract(input: Record<string, unknown>) {
  const { metadata, ...rest } = input;
  // trace_id identifies an MCP call; the strict product contract must never see it.
  delete rest.trace_id;
  const powerUp = (metadata as { power_up?: unknown } | undefined)?.power_up;
  const cleaned = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined));
  return parseProductCreateInput(powerUp !== undefined ? { ...cleaned, power_up: powerUp } : cleaned);
}
