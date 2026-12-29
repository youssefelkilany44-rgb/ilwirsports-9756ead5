import { type ReactNode } from "react";
import { HeadContent, Scripts } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  getRootDocumentAttributesFromCookieHeader,
  type RootDocumentAttributes,
} from "@/lib/root-document-attrs";
import { adsReviewMode, adsenseLoaderAllowed } from "@/lib/ads-config";
import { isAdSenseVerificationRoute, isAdForbiddenRoute, isWorshipContext } from "@/lib/worship-privacy";
import {
  ezoicConnectionAllowed, infolinksMayServe,
  type AdNetwork, type AdProvider,
} from "@/lib/ad-provider";
import { adsEnabled } from "@/lib/ads-config";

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
  enabledProviders,
  infolinksPid = null,
  infolinksApproved = false,
  infolinksServingEnabled = false,
  monetagVerificationName = null,
  monetagVerificationContent = null,
  monetagAccountApproved = false,
  headContent,
  scripts,
}: {
  children: ReactNode;
  documentAttributes?: RootDocumentAttributes;
  adProvider?: AdProvider;
  enabledProviders?: AdNetwork[];
  infolinksPid?: number | null;
  infolinksApproved?: boolean;
  infolinksServingEnabled?: boolean;
  monetagVerificationName?: string | null;
  monetagVerificationContent?: string | null;
  monetagAccountApproved?: boolean;
  headContent?: ReactNode;
  scripts?: ReactNode;
}) {
  const pathname = getRootDocumentRequestHints().pathname;
  // Independent provider selection: Google verification can stay while Ezoic
  // integrates. Neither network's presence is evidence of approved ads.
  const activeNetworks: readonly AdNetwork[] = enabledProviders ??
    (adProvider === "off" ? [] : [adProvider]);
  const loadAdSenseCode =
    // R266: the review bootstrap is independent of the owner's serving stack.
    // During the AdSense review window the verification loader must stay on
    // public routes even while another network (e.g. Adcash) is selected;
    // otherwise selecting a non-AdSense provider silently removes the code
    // Google's crawler needs to see.
    (activeNetworks.includes("adsense") || adsReviewMode()) &&
    adsenseLoaderAllowed() &&
    !isAdForbiddenRoute(pathname) &&
    (!adsReviewMode() || isAdSenseVerificationRoute(pathname));
  // After connection succeeded, the owner's toggle must control whether the
  // Ezoic connection is present. No vendor request when Ezoic is OFF.
  // Infolinks publisher identity is likewise scoped to its own selection.
  const loadEzoicConnection =
    activeNetworks.includes("ezoic") &&
    ezoicConnectionAllowed(pathname) &&
    !isAdForbiddenRoute(pathname);
  const showInfolinksPublisherIdentity =
    activeNetworks.includes("infolinks") &&
    pathname === "/play" && !isAdForbiddenRoute(pathname);
  const loadInfolinks =
    infolinksMayServe({
      enabledProviders: [...activeNetworks],
      infolinksPid, infolinksApproved, infolinksServingEnabled,
    }, true, pathname) && !isAdForbiddenRoute(pathname);
  return (
    <html
      lang={documentAttributes.lang}
      dir={documentAttributes.dir}
      className={documentAttributes.className}
      style={documentAttributes.style}
      data-clarity={documentAttributes["data-clarity"]}
      suppressHydrationWarning
    >
      <head>
        {/* Warm DNS/TLS to the ad + analytics origins while the document is
            parsing. Preconnect never blocks rendering or the load event; the
            scripts themselves are appended after `load` below. */}
        <link rel="preconnect" href="https://www.googletagmanager.com" />
        <link rel="preconnect" href="https://pagead2.googlesyndication.com" />
        <link rel="dns-prefetch" href="https://acscdn.com" />
        {loadEzoicConnection ? (
          <>
            {/* Ezoic official Step 2 connection. Gatekeeper FIRST and static in
                server-rendered <head>. Do not gate these tags on DB/React
                state, client effects, or ad approval: Ezoic crawler must see
                the original HTML. No display placements are requested here. */}
            <script data-cfasync="false" src="https://cmp.gatekeeperconsent.com/min.js" />
            <script data-cfasync="false" src="https://the.gatekeeperconsent.com/cmp.min.js" />
            {/* React 19 otherwise hoists async scripts ahead of the CMP in SSR.
                No-op onLoad opts these scripts out of resource hoisting without
                changing async browser loading; R251 SSR test enforces order. */}
            <script async onLoad={() => {}} src="https://www.ezojs.com/ezoic/sa.min.js" />
            <script
              dangerouslySetInnerHTML={{
                __html:
                  "window.ezstandalone=window.ezstandalone||{};" +
                  "window.ezstandalone.cmd=window.ezstandalone.cmd||[];" +
                  // Keep automatic intrusive formats off during account
                  // onboarding. Other formats also need dashboard controls.
                  "window.ezstandalone.cmd.push(function(){" +
                  "if(typeof window.ezstandalone.config==='function'){" +
                  "window.ezstandalone.config({disableInterstitial:true," +
                  "disableVideo:true,disableLeftSideRail:true," +
                  "disableRightSideRail:true});}});",
              }}
            />
            <script async onLoad={() => {}} src="https://ezoicanalytics.com/analytics.js" />
          </>
        ) : null}
        {/* HilltopAds publisher website ownership token, source: owner's
            official site verification panel. This is NOT an ad script. */}
        <meta name="80fd0a9a9927e69911b159f1816a3cb29b10a4cf"
              content="80fd0a9a9927e69911b159f1816a3cb29b10a4cf" />
        {/* Monetag publisher verification, using only a dashboard-supplied safe
            meta name/content pair, and only on the canonical homepage.
            No push/multitag worker is installed or registered. */}
        {pathname === "/" && monetagVerificationName && monetagVerificationContent ? (
          <meta name={monetagVerificationName} content={monetagVerificationContent} />
        ) : null}
        {/* Monetag verified Vignette zone #12322236. Exact vendor source is
            represented in SSR head; automatically executes for an enabled /play
            provider when previously-granted consent exists. No QA button. */}
        {(pathname === "/" || pathname === "/play") && activeNetworks.includes("monetag") && monetagAccountApproved ? (
          <script
            data-testid="monetag-vignette-head-bootstrap"
            dangerouslySetInnerHTML={{
              __html:
                "window.__ilwirMonetagEnabled=true;" +
                "window.__ilwirLoadMonetagVignette=function(){" +
                "try{" +
                "if(location.pathname!=='/play'&&location.pathname!=='/')return false;" +
                "if(window.__ilwirMonetagEnabled===false)return false;" +
                "if(localStorage.getItem('ilwir.ads_consent')!=='granted')return false;" +
                "if(document.querySelector('script[data-zone=12322236]'))return true;" +
                "(function(s){s.dataset.zone='12322236',s.src='https://n6wxm.com/vignette.min.js'})(document.head.appendChild(document.createElement('script')));" +
                "return true;}catch(e){return false;}};" +
                "window.__ilwirLoadMonetagVignette();" +
                "window.addEventListener('ilwir:ads-consent',function(e){" +
                "if(e.detail==='granted')window.__ilwirLoadMonetagVignette();" +
                "else document.querySelectorAll('script[data-zone=12322236]').forEach(function(s){s.remove()});" +
                "});",
            }}
          />
        ) : null}
        {/* Google Consent Mode v2 bootstrap — the FIRST executable script.
            Sets consent defaults, THEN appends gtag.js and (only while ads are
            enabled) adsbygoogle.js AFTER the window `load` event.

            Both tags used to be declared as route head() scripts, but React 19
            hoists `<script async src>` above every inline script in <head>, so
            no "default" could ever run first — measured, not assumed. Appending
            the tags from inside this script is the only ordering React cannot
            reshuffle.

            They are also deferred until after `load` (plus a short idle delay):
            a cold mobile trace on 29 Dec 2026 showed gtag.js taking 8.2s and
            adsbygoogle.js 7.6s and holding the load event open until 17.7s.
            Consent Mode defaults + config still queue immediately in dataLayer,
            so the deferred load is identical in effect.

            ADS_ENABLED=false (owner decision 2026-09-19): the adsbygoogle tag is
            NOT appended — no ad script loads anywhere. The Consent Mode default
            + gtag analytics bootstrap stay, so consent infrastructure and
            analytics are intact for the day ads are switched back on.

            EEA/UK/CH default to denied; everywhere else granted;
            setAdsConsent() in AdSenseLoader issues the consent update. */}
        {/* R166: Strict zero-GA4/GTM isolation on /deen and all worship routes */}
        {!isWorshipContext(pathname) ? (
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
                "(function(){function load(){var h=document.head;" +
                "function add(src,co){var s=document.createElement('script');s.async=true;s.src=src;" +
                "if(co){s.crossOrigin='anonymous';}h.appendChild(s);}" +
                "add('https://www.googletagmanager.com/gtag/js?id=G-275K6EML37',false);" +
                (loadAdSenseCode
                  ? "add('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8601180242474373',true);"
                  : "") +
                "}" +
                "if(document.readyState==='complete'){setTimeout(load,1500);}" +
                "else{window.addEventListener('load',function(){setTimeout(load,1500);},{once:true});}" +
                "})();",
            }}
          />
        ) : null}
        {/* assetCrossOrigin="anonymous" on script assets: the SSR manifest
            emits `<link rel="modulepreload" href="/assets/…">` WITHOUT a
            crossorigin attribute while module scripts are fetched in CORS
            mode, so Chrome did not reuse the preload and downloaded the 2 MB
            entry bundle twice on a cold visit (29 Dec trace: 6.5s preload +
            14.5s duplicate script). Matching the fetch mode makes one fetch. */}
        {headContent === undefined ? (
          <HeadContent assetCrossOrigin={{ script: "anonymous" }} />
        ) : (
          headContent
        )}
      </head>
      <body suppressHydrationWarning>
        {children}
        {scripts === undefined ? <Scripts /> : scripts}
        {showInfolinksPublisherIdentity ? (
          // Infolinks supplied publisher identity: keep it in the static
          // public /play HTML for the onboarding reviewer. Infolinks does not
          // authorize ad serving until approval, explicit admin enablement,
          // global ads release gate, and visitor consent are satisfied.
          <script
            type="text/javascript"
            data-ilwir-ad-network="infolinks-publisher-identity"
            dangerouslySetInnerHTML={{
              __html: "var infolinks_pid = " + JSON.stringify(infolinksPid || 3449806) +
                "; var infolinks_wsid = 0;",
            }}
          />
        ) : null}
        {loadInfolinks ? (
          // Infolinks requires its supplied code before closing </body>.
          // Its generic integration auto-selects ad formats; a fixed-size
          // banner is NOT guaranteed without a separately issued unit.
          <script
            data-ilwir-ad-network="infolinks"
            dangerouslySetInnerHTML={{
              __html:
                "window.infolinks_pid=" + JSON.stringify(infolinksPid) + ";" +
                "window.infolinks_wsid=0;" +
                "(function(){var loaded=false;" +
                "function ok(){try{return window.localStorage.getItem('ilwir.ads_consent')==='granted';}catch(_){return false;}}" +
                "function start(){if(loaded||!ok()||location.pathname!='/play')return;" +
                "loaded=true;window.__ilwirInfolinksLoaded=true;" +
                "var s=document.createElement('script');" +
                "s.src='https://resources.infolinks.com/js/infolinks_main.js';" +
                "s.async=true;document.body.appendChild(s);}" +
                "window.addEventListener('ilwir:ads-consent',function(e){" +
                "if(e.detail==='granted')start();else if(loaded)location.reload();});start();})();",
            }}
          />
        ) : null}
      </body>
    </html>
  );
}
