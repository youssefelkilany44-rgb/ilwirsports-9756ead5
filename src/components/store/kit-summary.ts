import { translate } from "@/lib/i18n";

/** Maps store_product_packages.included_items (English catalog data) to i18n keys; unknown items render as-is. */
export const KIT_INCLUDED_ITEM_KEY: Record<string, string> = {
  "Official ILWIR jersey": "store.kit.item.officialJersey",
  "Matching shorts": "store.kit.item.matchingShorts",
  "Anti-slip socks": "store.kit.item.antiSlipSocks",
  "Compression leg sleeves": "store.kit.item.compressionSleeves",
  "Shin guards": "store.kit.item.shinGuards",
  "Sports bands or tape": "store.kit.item.sportsBands",
  "Drawstring bag": "store.kit.item.drawstringBag",
};


/** @deprecated English source string; render via t("store.kit.samePrint") instead. */
export const SAME_PRINT_NOTICE =
  "Quantity 2+ prints the same name and number on every shirt. For different names, add each kit separately.";

const KIT_MODE_KEY: Record<string, string> = {
  standard: "store.kit.mode.standard",
  number_only: "store.kit.mode.number_only",
  name_number: "store.kit.mode.name_number",
};

type TranslateFn = (key: string, values?: Record<string, string | number>) => string;

/** Human summary of kit values; never shows raw option ids. */
export function kitSummary(values: Record<string, string>, t?: TranslateFn): string {
  const tt: TranslateFn = t ?? ((key, v) => translate("en", key, v));
  const modeId = values.personalization_mode;
  return [
    modeId ? tt(KIT_MODE_KEY[modeId] ?? "store.kit.mode.custom") : null,
    values.printed_name ? `${tt("store.kit.cart.namePrefix")} ${values.printed_name}` : null,
    values.player_number ? `${tt("store.kit.cart.noPrefix")} ${values.player_number}` : null,
  ].filter(Boolean).join(" · ");
}

export function isPersonalizedKit(values: Record<string, string> | null | undefined): boolean {
  return !!values && Object.keys(values).length > 0 && values.personalization_mode !== "standard";
}
