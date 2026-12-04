import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { act } from "react";
import { RootShell } from "@/components/root/RootShell";
import { getRootDocumentAttributesFromCookieHeader } from "@/lib/root-document-attrs";

const CASES = [
  {
    name: "default English night",
    cookie: "",
    expected: { lang: "en", dir: "ltr", className: "", colorScheme: "dark" },
  },
  {
    name: "Arabic day",
    cookie: "ilwir_locale=ar; ilwir_theme=day",
    expected: { lang: "ar", dir: "ltr", className: "light", colorScheme: "light" },
  },
  {
    name: "Urdu night",
    cookie: "ilwir_locale=ur; ilwir_theme=night",
    expected: { lang: "ur", dir: "ltr", className: "", colorScheme: "dark" },
  },
  {
    name: "Malay day",
    cookie: "ilwir_locale=ms; ilwir_theme=day",
    expected: { lang: "ms", dir: "ltr", className: "light", colorScheme: "light" },
  },
  {
    name: "localized route Arabic day",
    cookie: "ilwir_locale=en; ilwir_theme=day",
    pathname: "/ar-ae",
    expected: { lang: "ar-AE", dir: "ltr", className: "light", colorScheme: "light" },
  },
] as const;

function shell(attrs: ReturnType<typeof getRootDocumentAttributesFromCookieHeader>) {
  return (
    <RootShell documentAttributes={attrs} headContent={null} scripts={null}>
      <main id="main-content">ILWIR</main>
    </RootShell>
  );
}

function currentDocumentAttrs() {
  return {
    lang: document.documentElement.getAttribute("lang") ?? "",
    dir: document.documentElement.getAttribute("dir") ?? "",
    className: document.documentElement.className,
    colorScheme: document.documentElement.style.colorScheme,
  };
}

describe("RootShell SSR document attributes", () => {
  for (const testCase of CASES) {
    it(`hydrates without changing html attrs for ${testCase.name}`, async () => {
      const attrs = getRootDocumentAttributesFromCookieHeader(testCase.cookie, {
        pathname: "pathname" in testCase ? testCase.pathname : undefined,
      });
      const serverHtml = `<!doctype html>${renderToString(shell(attrs))}`;
      document.open();
      document.write(serverHtml);
      document.close();

      expect(currentDocumentAttrs()).toEqual(testCase.expected);
      const beforeHydration = currentDocumentAttrs();

      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      let root: ReturnType<typeof hydrateRoot> | null = null;
      await act(async () => {
        root = hydrateRoot(document, shell(attrs));
        await Promise.resolve();
      });

      expect(currentDocumentAttrs()).toEqual(beforeHydration);
      expect(consoleError.mock.calls.map((args) => args.join(" ")).join("\n")).not.toMatch(
        /hydration|hydrated|server rendered HTML|did not match/i,
      );

      await act(async () => {
        root?.unmount();
      });
      consoleError.mockRestore();
    });
  }
});
