import { type ReactNode } from "react";
import { HeadContent, Scripts } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  getRootDocumentAttributesFromCookieHeader,
  type RootDocumentAttributes,
} from "@/lib/root-document-attrs";

const getRootDocumentCookieHeader = createIsomorphicFn()
  .server(() => {
    try {
      return getRequest().headers.get("cookie") ?? "";
    } catch {
      return "";
    }
  })
  .client(() => (typeof document === "undefined" ? "" : document.cookie));

function getInitialRootDocumentAttributes(): RootDocumentAttributes {
  return getRootDocumentAttributesFromCookieHeader(getRootDocumentCookieHeader());
}

export function RootShell({
  children,
  documentAttributes = getInitialRootDocumentAttributes(),
  headContent,
  scripts,
}: {
  children: ReactNode;
  documentAttributes?: RootDocumentAttributes;
  headContent?: ReactNode;
  scripts?: ReactNode;
}) {
  return (
    <html
      lang={documentAttributes.lang}
      dir={documentAttributes.dir}
      className={documentAttributes.className}
      style={documentAttributes.style}
    >
      <head>{headContent === undefined ? <HeadContent /> : headContent}</head>
      <body>
        {children}
        {scripts === undefined ? <Scripts /> : scripts}
      </body>
    </html>
  );
}