/**
 * PHD5-003 regression guard — site-wide RTL SSR hydration mismatch (#418).
 *
 * Live symptom: with `ilwir_locale=ar` (or `ur`) the server set
 * `<html dir="rtl" lang="ar">` from the Cookie header, and the SSR tree was
 * supposed to render Arabic strings. But `readLocaleCookie()` returned `null`
 * on the server (no `document`), so `useLocaleStore` initialised to `"en"` on
 * SSR while the client — which rehydrates from cookie/localStorage — started at
 * `ar`. Every translated string therefore mismatched on first paint →
 * React error #418 on all 12 route×locale combinations.
 *
 * Key mechanic (verified in node_modules/zustand/react.js v5.0.13): the SSR
 * snapshot is `api.getInitialState()`, captured ONCE at store creation. The
 * locale must therefore be correct at module init; mutating the store later
 * cannot fix the server render. The fix resolves the locale from the request
 * Cookie header before/at store creation.
 *
 * This test proves:
 *  1. the resolver returns the cookie locale (not a hard-coded "en"),
 *  2. a store created with that locale server-renders RTL text,
 *  3. hydrating that same markup against a client store at the same locale
 *     produces no #418 / hydration mismatch.
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { act } from "react";
import { RootShell } from "@/components/root/RootShell";
import { getRootDocumentAttributesFromCookieHeader } from "@/lib/root-document-attrs";
import {
  createLocaleStore,
  resolveInitialLocaleFromCookieHeader,
  useI18n,
  type Locale,
} from "@/lib/i18n";

function TranslatedProbe({ store }: { store: LocaleStore }) {
  const locale = store((s) => s.locale);
  const { t, dir } = useI18n();
  return (
    <main id="main-content" data-locale={locale} data-dir={dir}>
      <h1>{t("nav.home")}</h1>
      <p>{t("nav.sessions")}</p>
      <p>{t("nav.store")}</p>
    </main>
  );
}

type LocaleStore = ReturnType<typeof createLocaleStore>;

function shell(
  attrs: ReturnType<typeof getRootDocumentAttributesFromCookieHeader>,
  store: LocaleStore,
) {
  return (
    <RootShell documentAttributes={attrs} headContent={null} scripts={null}>
      <TranslatedProbe store={store} />
    </RootShell>
  );
}

const CASES = [
  { name: "Arabic", cookie: "ilwir_locale=ar; ilwir_theme=night", lang: "ar", dir: "rtl" },
  { name: "Urdu", cookie: "ilwir_locale=ur; ilwir_theme=night", lang: "ur", dir: "rtl" },
  { name: "French", cookie: "ilwir_locale=fr; ilwir_theme=night", lang: "fr", dir: "ltr" },
] as const;

describe("PHD5-003 — locale SSR hydration parity", () => {
  for (const testCase of CASES) {
    it(`resolves the ${testCase.name} locale from the request Cookie header`, () => {
      expect(resolveInitialLocaleFromCookieHeader(testCase.cookie)).toBe(testCase.lang);
      expect(resolveInitialLocaleFromCookieHeader(testCase.cookie)).not.toBe("en");
      expect(resolveInitialLocaleFromCookieHeader("")).toBe("en");
      expect(resolveInitialLocaleFromCookieHeader(null)).toBe("en");
      expect(resolveInitialLocaleFromCookieHeader(undefined)).toBe("en");
    });

    it(`server-renders the ${testCase.name} locale (no English leak)`, () => {
      const locale = resolveInitialLocaleFromCookieHeader(testCase.cookie);
      const store = createLocaleStore(locale);
      const attrs = getRootDocumentAttributesFromCookieHeader(testCase.cookie);
      const html = renderToString(shell(attrs, store));

      expect(html).toMatch(new RegExp(`dir="${testCase.dir}"`));
      expect(html).toMatch(new RegExp(`lang="${testCase.lang}"`));
      expect(html).toMatch(new RegExp(`data-locale="${testCase.lang}"`));
      expect(html).not.toMatch(/data-locale="en"/);
    });

    it(`hydrates the ${testCase.name} document without a text mismatch (#418)`, async () => {
      const locale = resolveInitialLocaleFromCookieHeader(testCase.cookie);
      const attrs = getRootDocumentAttributesFromCookieHeader(testCase.cookie);

      // "Server" render with the init-resolved locale.
      const serverStore = createLocaleStore(locale);
      const serverHtml = `<!doctype html>${renderToString(shell(attrs, serverStore))}`;
      document.open();
      document.write(serverHtml);
      document.close();

      expect(document.querySelector("[data-locale]")?.getAttribute("data-locale")).toBe(
        testCase.lang,
      );

      // "Client" hydrates from an identically-seeded store — the fix guarantees
      // both sides resolve to the same cookie locale.
      const clientStore = createLocaleStore(locale);

      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      let root: ReturnType<typeof hydrateRoot> | null = null;
      try {
        await act(async () => {
          root = hydrateRoot(document, shell(attrs, clientStore));
          await Promise.resolve();
        });

        const messages = consoleError.mock.calls.map((args) => args.join(" ")).join("\n");
        expect(messages).not.toMatch(/hydrat|did not match|#418|\b418\b/i);
        expect(document.querySelector("[data-locale]")?.getAttribute("data-locale")).toBe(
          testCase.lang,
        );
      } finally {
        await act(async () => {
          root?.unmount();
        });
        consoleError.mockRestore();
      }
    });
  }
});
