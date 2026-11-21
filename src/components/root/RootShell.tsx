import { type ReactNode } from "react";
import { HeadContent, Scripts } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  getRootDocumentAttributesFromCookieHeader,
  type RootDocumentAttributes,
} from "@/lib/root-document-attrs";
import { adsReviewMode, adsenseLoaderAllowed } from "@/lib/ads-config";
import { isAdSenseVerificationRoute, isAdForbiddenRoute } from "@/lib/worship-privacy";
import { ezoicConnectionAllowed, type AdProvider } from "@/lib/ad-provider";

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
  adProvider = "adsense",
  headContent,
  scripts,
}: {
  children: ReactNode;
  documentAttributes?: RootDocumentAttributes;
  adProvider?: AdProvider;
  headContent?: ReactNode;
  scripts?: ReactNode;
}) {
  const pathname = getRootDocumentRequestHints().pathname;
  // Site-verification code in production review mode, no ad units until
  // Google explicitly approves the site. Never bootstrap on private/transactional paths.
  const loadAdSenseCode =
    adProvider === "adsense" &&
    adsenseLoaderAllowed() &&
    !isAdForbiddenRoute(pathname) &&
    (!adsReviewMode() || isAdSenseVerificationRoute(pathname));
  // Ezoic's connection scripts may appear on public, substantial reading
  // pages even when ad serving is globally disabled. Never run them on
  // transactional/private/worship routes or alongside Google ad tags.
  const loadEzoicConnection =
    adProvider === "ezoic" &&
    ezoicConnectionAllowed(pathname) &&
    !isAdForbiddenRoute(pathname);
  return (
    <html
      lang={documentAttributes.lang}
      dir={documentAttributes.dir}
      className={documentAttributes.className}
      style={documentAttributes.style}
      suppressHydrationWarning
    >
      <head>
        {/* Google Consent Mode v2 bootstrap — the FIRST executable script.
            Sets consent defaults, THEN appends gtag.js and (only while ads are
            enabled) adsbygoogle.js.

            Both tags used to be declared as route head() scripts, but React 19
            hoists `<script async src>` above every inline script in <head>, so
            no "default" could ever run first — measured, not assumed. Appending
            the tags from inside this script is the only ordering React cannot
            reshuffle.

            ADS_ENABLED=false (owner decision 2026-09-19): the adsbygoogle tag is
            NOT appended — no ad script loads anywhere. The Consent Mode default
            + gtag analytics bootstrap stay, so consent infrastructure and
            analytics are intact for the day ads are switched back on.

            EEA/UK/CH default to denied; everywhere else granted;
            setAdsConsent() in AdSenseLoader issues the consent update. */}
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
              "});" +
              "gtag('js',new Date());gtag('config','G-275K6EML37');" +
              "(function(){var d=document,h=d.head;" +
              "function add(src,co){var s=d.createElement('script');s.async=true;s.src=src;" +
              "if(co){s.crossOrigin='anonymous';}h.appendChild(s);}" +
              "add('https://www.googletagmanager.com/gtag/js?id=G-275K6EML37',false);" +
              (loadAdSenseCode
                ? "add('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8601180242474373',true);" +
                  "})();"
                : "})();"),
          }}
        />
        {loadEzoicConnection ? (
          <>
            {/* Ezoic JavaScript integration: publisher's consent manager comes
                before the ads runtime. These tags do not request ad units. */}
            <script data-cfasync="false" src="https://cmp.gatekeeperconsent.com/min.js" />
            <script data-cfasync="false" src="https://the.gatekeeperconsent.com/cmp.min.js" />
            <script
              dangerouslySetInnerHTML={{
                __html: "window.ezstandalone=window.ezstandalone||{};window.ezstandalone.cmd=window.ezstandalone.cmd||[];",
              }}
            />
            <script defer src="https://www.ezojs.com/ezoic/sa.min.js" />
          </>
        ) : null}
        {headContent === undefined ? <HeadContent /> : headContent}
      </head>
      <body suppressHydrationWarning>
        {children}
        {scripts === undefined ? <Scripts /> : scripts}
      </body>
    </html>
  );
}
