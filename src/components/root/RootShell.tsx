import { type ReactNode } from "react";
import { HeadContent, Scripts } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  getRootDocumentAttributesFromCookieHeader,
  type RootDocumentAttributes,
} from "@/lib/root-document-attrs";

const getRootDocumentRequestHints = createIsomorphicFn()
  .server(() => {
    try {
      const request = getRequest();
      return {
        cookieHeader: request.headers.get("cookie") ?? "",
        pathname: new URL(request.url).pathname,
      };
    } catch {
      return { cookieHeader: "", pathname: "/" };
    }
  })
  .client(() => ({
    cookieHeader: typeof document === "undefined" ? "" : document.cookie,
    pathname: typeof location === "undefined" ? "/" : location.pathname,
  }));

function getInitialRootDocumentAttributes(): RootDocumentAttributes {
  const { cookieHeader, pathname } = getRootDocumentRequestHints();
  return getRootDocumentAttributesFromCookieHeader(cookieHeader, { pathname });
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
      suppressHydrationWarning
    >
      <head>{headContent === undefined ? <HeadContent /> : headContent}</head>
      <body suppressHydrationWarning>
        {children}
        {scripts === undefined ? <Scripts /> : scripts}
      </body>
    </html>
  );
}
