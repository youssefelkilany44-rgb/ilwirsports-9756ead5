/**
 * Admin is English-only. `useI18n` follows the visitor's app language (a
 * Malay-locale staff account got Malay admin pages), so admin surfaces use
 * this instead. Same shape as useI18n, fixed to English.
 */
import * as React from "react";
import { translate } from "@/lib/i18n";

const t = (key: string, values?: Record<string, string | number>) => translate("en", key, values);

export function useAdminI18n() {
  return React.useMemo(
    () => ({ locale: "en" as const, setLocale: () => {}, t, dir: "ltr" as const }),
    [],
  );
}
