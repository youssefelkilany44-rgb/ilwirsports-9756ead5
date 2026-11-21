import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { RootShell } from "@/components/root/RootShell";

const source = (path: string) => readFileSync(path, "utf8");
const documentAttributes = {
  lang: "en",
  dir: "ltr" as const,
  className: "",
  style: {},
};

describe("Spec036 R251 Ezoic and Infolinks publisher connection", () => {
  it("exposes Ezoic header independently of an enabled ad network", () => {
    const root = source("src/components/root/RootShell.tsx");
    expect(root).toContain("const loadEzoicConnection =");
    expect(root).toContain("ezoicConnectionAllowed(pathname) &&");
    expect(root).not.toContain('activeNetworks.includes("ezoic") &&');
    expect(root).toContain("ezoicanalytics.com/analytics.js");
    expect(root).toContain("disableInterstitial:true");
  });

  it("renders the official consent and Ezoic scripts in correctly ordered SSR head", () => {
    const html = renderToStaticMarkup(
      <RootShell
        documentAttributes={documentAttributes}
        adProvider="off"
        enabledProviders={[]}
        headContent={null}
        scripts={null}
      >
        <div>ILWIR SPORTS</div>
      </RootShell>,
    );
    const required = [
      "cmp.gatekeeperconsent.com/min.js",
      "the.gatekeeperconsent.com/cmp.min.js",
      "www.ezojs.com/ezoic/sa.min.js",
      "window.ezstandalone",
      "ezoicanalytics.com/analytics.js",
    ];
    const indexes = required.map((part) => html.indexOf(part));
    expect(indexes).toEqual(indexes.slice().sort((a, b) => a - b));
    expect(indexes.every((i) => i > 0 && i < html.indexOf("</head>"))).toBe(true);
    expect(html).toContain('data-cfasync="false"');
    expect(html).not.toContain("ezoic-pub-ad-placeholder-");
  });

  it("adds the owner's Infolinks publisher variables in the public SSR body", () => {
    const root = source("src/components/root/RootShell.tsx");
    expect(root).toContain("var infolinks_pid = ");
    expect(root).toContain("var infolinks_wsid = 0;");
    expect(root).toContain("showInfolinksPublisherIdentity ? (");
    expect(root).toContain("infolinksMayServe({");
    expect(root).toContain("ilwir.ads_consent");
    expect(root).toContain("resources.infolinks.com/js/infolinks_main.js");
  });

  it("retains protected page and review-stage ad serving restrictions", () => {
    const root = source("src/components/root/RootShell.tsx");
    expect(root).toContain("!isAdForbiddenRoute(pathname)");
    expect(root).toContain('pathname === "/play" && !isAdForbiddenRoute(pathname)');
    expect(root).toContain("loadInfolinks ? (");
  });
});
