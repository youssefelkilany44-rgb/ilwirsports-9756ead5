/**
 * Localize the label/value of a stored customer-input display part (order lines,
 * receipt, cart). The stored snapshot carries English label text; the part id and
 * the option label identify it, so map those to i18n keys and fall back to the
 * stored English when a key is missing.
 */
type T = (key: string, vars?: Record<string, string | number>) => string;
type Part = { id?: string; label?: string; value?: unknown };

const LABEL_KEY: Record<string, string> = {
  personalization_mode: "sk.in.mode",
  printed_name: "sk.in.printedName",
  player_number: "sk.in.playerNumber",
};
const MODE_VALUE_ID: Record<string, string> = {
  "standard": "standard",
  "number only": "number_only",
  "name + number": "name_number",
};

const EN_DEFAULT: Record<string, string> = {
  "sk.in.mode": "Personalization",
  "sk.in.printedName": "Printed player name",
  "sk.in.playerNumber": "Player number",
};

function tr(t: T, key: string, fallback: string): string {
  const out = t(key);
  if (!out || out === key || out.startsWith("\u27E6")) return fallback;
  // English locale: keep the stored label exactly as the order recorded it.
  if (EN_DEFAULT[key] === out) return fallback;
  return out;
}

export function localizedPartLabel(part: Part, t: T): string {
  const key = part.id ? LABEL_KEY[part.id] : undefined;
  return key ? tr(t, key, String(part.label ?? "")) : String(part.label ?? "");
}

export function localizedPartValue(part: Part, t: T): string {
  const raw = String(part.value ?? "");
  if (part.id === "personalization_mode") {
    const id = MODE_VALUE_ID[raw.trim().toLowerCase()];
    if (id) return tr(t, `store.kit.mode.${id}`, raw);
  }
  return raw;
}
