// 021 T011 / FR-001 / FR-040 — the provider owns one store per app instance and never lets
// a stored value override an explicit request locale. Renders real components.
import { describe, expect, it, afterEach, vi } from "vitest";
import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { LocaleStoreProvider, useLocaleStore, LOCALE_STORAGE_KEY } from "@/lib/i18n";

/**
 * Opt out of the setup-level render wrapper.
 *
 * `src/test/setup.ts` mounts `<LocaleStoreProvider initial="en">` around every
 * `render` so component tests don't each have to. This file is the one place
 * that must NOT have it: its last case asserts the hook throws when no provider
 * is mounted, which an auto-wrapper would silently satisfy. Returning the real
 * module (per-file mocks beat setup mocks) restores the bare render.
 */
vi.mock("@testing-library/react", async (importOriginal) => await importOriginal());

function ShowLocale() {
  const locale = useLocaleStore((s) => s.locale);
  return <p data-testid="loc">{locale}</p>;
}

afterEach(() => {
  cleanup();
  document.cookie = "ilwir_locale=; Path=/; Max-Age=0";
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
});

describe("021 T011 request-owned locale provider", () => {
  it("first paint uses the request-resolved locale", () => {
    render(
      <LocaleStoreProvider initial="ar">
        <ShowLocale />
      </LocaleStoreProvider>,
    );
    expect(screen.getByTestId("loc")).toHaveTextContent("ar");
  });

  it("two providers keep two independent stores (no shared module state)", () => {
    render(
      <>
        <LocaleStoreProvider initial="ur">
          <ShowLocale />
        </LocaleStoreProvider>
        <LocaleStoreProvider initial="fr">
          <ShowLocale />
        </LocaleStoreProvider>
      </>,
    );
    const values = screen.getAllByTestId("loc").map((n) => n.textContent);
    expect(values).toEqual(["ur", "fr"]);
  });

  it("a stored choice does not override an explicit request locale", () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, JSON.stringify({ state: { locale: "tr" }, version: 0 }));
    document.cookie = "ilwir_locale=ar; Path=/";
    render(
      <LocaleStoreProvider initial="ar">
        <ShowLocale />
      </LocaleStoreProvider>,
    );
    expect(screen.getByTestId("loc")).toHaveTextContent("ar");
  });

  it("a stale local-only preference cannot override the server-negotiated locale", () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, JSON.stringify({ state: { locale: "tr" }, version: 0 }));
    render(<LocaleStoreProvider initial="ur"><ShowLocale /></LocaleStoreProvider>);
    expect(screen.getByTestId("loc")).toHaveTextContent("ur");
  });

  it("the hook throws outside a provider instead of silently reading en", () => {
    const original = console.error;
    console.error = () => {};
    try {
      expect(() => render(<ShowLocale />)).toThrow(/inside LocaleStoreProvider/);
    } finally {
      console.error = original;
    }
  });
});
