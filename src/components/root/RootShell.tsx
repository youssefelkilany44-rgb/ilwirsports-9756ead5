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
      <head>
        {/* Google Consent Mode v2 defaults.
            MUST be the first executable script in <head>, before gtag.js and
            before adsbygoogle.js. It cannot live in the route head() scripts
            array: TanStack emits src-scripts ahead of inline children, so the
            defaults rendered AFTER both tags and were useless. Rendering it
            here, ahead of <HeadContent />, is the only placement that
            guarantees the ordering Google requires.
            EEA/UK/CH default to denied; setAdsConsent() issues the update. */}
        <script
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{
            __html:
              "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}" +
              "gtag('consent','default',{" +
              "ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'," +
              "analytics_storage:'denied',wait_for_update:500," +
              "region:['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IS','IE','IT','LV','LI','LT','LU','MT','NL','NO','PL','PT','RO','SK','SI','ES','SE','GB','CH']" +
              "});" +
              "gtag('consent','default',{" +
              "ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted',analytics_storage:'granted'" +
              "});",
          }}
        />
        {headContent === undefined ? <HeadContent /> : headContent}
      </head>
      <body suppressHydrationWarning>
        {children}
        {scripts === undefined ? <Scripts /> : scripts}
      </body>
    </html>
  );
}
