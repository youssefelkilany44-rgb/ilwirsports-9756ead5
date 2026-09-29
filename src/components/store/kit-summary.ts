export const SAME_PRINT_NOTICE =
  "Quantity 2+ prints the same name and number on every shirt. For different names, add each kit separately.";

const KIT_MODE_LABEL: Record<string, string> = {
  standard: "Standard",
  number_only: "Number only",
  name_number: "Name + number",
};

/** Human summary of kit values; never shows raw option ids. */
export function kitSummary(values: Record<string, string>): string {
  const modeId = values.personalization_mode;
  return [
    modeId ? (KIT_MODE_LABEL[modeId] ?? "Custom") : null,
    values.printed_name ? `Name ${values.printed_name}` : null,
    values.player_number ? `No. ${values.player_number}` : null,
  ].filter(Boolean).join(" · ");
}

export function isPersonalizedKit(values: Record<string, string> | null | undefined): boolean {
  return !!values && Object.keys(values).length > 0 && values.personalization_mode !== "standard";
}
