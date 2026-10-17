// 021 test support — renders a tree inside a request-owned locale provider (FR-001).
// Replaces the old module-singleton `useLocaleStore.setState` used by club tests.
import * as React from "react";
import { render, type RenderResult } from "@testing-library/react";
import { LocaleStoreProvider, type Locale } from "@/lib/i18n";

export function renderInLocale(ui: React.ReactElement, locale: Locale): RenderResult {
  return render(<LocaleStoreProvider initial={locale}>{ui}</LocaleStoreProvider>);
}
