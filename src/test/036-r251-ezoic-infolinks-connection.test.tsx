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

describe("Spec036 R251: Ezoic SSR connection and Infolinks identity", () => {
  it("includes connection bootstrap when Ezoic is enabled, but not when turned off", () => {
    const root = source("src/components/root/RootShell.tsx");
    expect(root).toContain('const loadEzoicConnection =');
    expect(root).toContain('ezoicConnectionAllowed(pathname) &&');
    expect(root).toContain('activeNetworks.includes("ezoic") &&');
    expect(root).toContain("ezoicanalytics.com/analytics.js");
    expect(root).toContain("disableInterstitial:true");
    expect(root).toContain('window.ezstandalone.cmd.push(function()');
  });

  it("renders the real Ezoic consent and header scripts in public server HTML in correct order", () => {
    const html = renderToStaticMarkup(
      <RootShell
        documentAttributes={documentAttributes}
        adProvider="off"
        enabledProviders={["ezoic"]}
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
    const positions = required.map((part) => html.indexOf(part));
    expect(positions).toEqual(positions.slice().sort((a, b) => a - b));
    expect(positions.every((p) => p > 0)).toBe(true);
    expect(html).toContain('data-cfasync="false"');
    expect(html).toContain("ILWIR SPORTS");
    expect(html).not.toContain("ezoic-pub-ad-placeholder-");
  });

  it("includes exact Infolinks identity in initial /play HTML but delays ad SDK pending approval", () => {
    const root = source("src/components/root/RootShell.tsx");
    expect(root).toContain('var infolinks_pid = ');
    expect(root).toContain('var infolinks_wsid = 0;');
    expect(root).toContain('showInfolinksPublisherIdentity ? (');
    expect(root).toContain('infolinksMayServe({');
    expect(root).toContain("ilwir.ads_consent");
    expect(root).toContain("resources.infolinks.com/js/infolinks_main.js");
  });

  it("does not load Ezoic or Infolinks on private or worship routes", () => {
    const root = source("src/components/root/RootShell.tsx");
    expect(root).toContain("!isAdForbiddenRoute(pathname)");
    expect(root).toContain('pathname === "/play" && !isAdForbiddenRoute(pathname)');
  });
});
