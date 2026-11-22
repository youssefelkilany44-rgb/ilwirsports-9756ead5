import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  DEFAULT_INFOLINKS_PID, NETWORK_ORDER, parseAdNetworks, parseEzoicPlaceholderId,
  parseInfolinksPid, resolvePublicAdSettings, ezoicMayServe, infolinksMayServe,
  ezoicConnectionAllowed, infolinksConnectionAllowed,
} from "@/lib/ad-provider";

const source = (path: string) => readFileSync(path, "utf8");
const all = resolvePublicAdSettings({
  ad_networks_enabled: ["infolinks", "ezoic", "adsense", "adsense"],
  ezoic_placeholder_id: "101",
  ezoic_account_approved: true, ezoic_ads_enabled: true,
  infolinks_pid: String(DEFAULT_INFOLINKS_PID),
  infolinks_account_approved: true, infolinks_ads_enabled: true,
});

describe("R248 independent publisher selection and consent-safety gates", () => {
  it("keeps prior AdSense verification on when no multi-select settings were saved", () => {
    expect(resolvePublicAdSettings({}).enabledProviders).toEqual(["adsense"]);
    expect(resolvePublicAdSettings({ad_network_provider:"ezoic"}).enabledProviders).toEqual(["ezoic"]);
    expect(resolvePublicAdSettings({ad_network_provider:"off"}).enabledProviders).toEqual([]);
  });
  it("allows any combination, removes duplicates, and always keeps fixed stack order", () => {
    expect(NETWORK_ORDER).toEqual(["adsense", "ezoic", "infolinks", "hilltopads", "monetag", "adcash"]);
    expect(all.enabledProviders).toEqual(["adsense", "ezoic", "infolinks"]);
    expect(parseAdNetworks(["infolinks", "unknown"])).toEqual(["infolinks"]);
    expect(parseAdNetworks(["hilltopads", "ezoic"])).toEqual(["ezoic", "hilltopads"]);
    expect(parseAdNetworks([])).toEqual([]);
  });
  it("uses real owner-supplied Infolinks ID and rejects invalid IDs", () => {
    expect(DEFAULT_INFOLINKS_PID).toBe(3449806);
    expect(parseInfolinksPid("3449806")).toBe(3449806);
    for (const x of ["", "0", "script", "12.3", "3449806<script>", -2, 0]) {
      expect(parseInfolinksPid(x)).toBeNull();
    }
    expect(parseEzoicPlaceholderId("900")).toBeNull();
  });
  it("never begins Infolinks ad loading from a mere toggle or integration code", () => {
    const passive = resolvePublicAdSettings({ad_networks_enabled:["infolinks"]});
    expect(passive.enabledProviders).toEqual(["infolinks"]);
    expect(passive.infolinksPid).toBe(DEFAULT_INFOLINKS_PID);
    expect(infolinksMayServe(passive, true, "/play")).toBe(false);
    expect(infolinksMayServe({...passive,infolinksApproved:true}, true, "/play")).toBe(false);
    expect(infolinksMayServe({...passive,infolinksServingEnabled:true}, true, "/play")).toBe(false);
    expect(infolinksMayServe(all, false, "/play")).toBe(false);
    expect(infolinksMayServe(all, true, "/play")).toBe(true);
  });
  it("does not load Infolinks onto blog, private, worship or checkout routes", () => {
    expect(infolinksConnectionAllowed("/play")).toBe(true);
    expect(infolinksConnectionAllowed("/blog/article")).toBe(false);
    for (const route of ["/admin", "/checkout", "/deen", "/join/a", "/settings", "/blog/x"]) {
      expect(infolinksMayServe(all, true, route)).toBe(false);
    }
  });
  it("keeps Ezoic connection separate from ad display", () => {
    expect(ezoicConnectionAllowed("/blog/example")).toBe(true);
    const unapproved = {...all, ezoicApproved:false};
    expect(ezoicMayServe(unapproved, true, "/play")).toBe(false);
    expect(ezoicMayServe(all, true, "/play")).toBe(true);
    expect(ezoicMayServe(all, false, "/play")).toBe(false);
  });
  it("preserves independent AdSense and Ezoic head integrations", () => {
    const root = source("src/components/root/RootShell.tsx");
    expect(root).toContain('activeNetworks.includes("adsense")');
    expect(root).toContain("const loadEzoicConnection =");
    expect(root).toContain("cmp.gatekeeperconsent.com/min.js");
    expect(root).toContain("www.ezojs.com/ezoic/sa.min.js");
    expect(root).toContain("resources.infolinks.com/js/infolinks_main.js");
    expect(root).toContain("window.infolinks_wsid=0");
    expect(root).toContain("ilwir.ads_consent");
    expect(root).toContain("window.__ilwirInfolinksLoaded=true");
    expect(root).toContain("location.pathname!='/play'");
  });
  it("stacks only enabled publishers on /play using existing AdSlot width", () => {
    const stack = source("src/components/ads/AdNetworkStack.tsx");
    const play = source("src/components/play/PlaySponsorSection.tsx");
    expect(play).toContain('<AdNetworkStack');
    expect(stack).toContain('enabled.includes("adsense")');
    expect(stack).toContain('enabled.includes("ezoic")');
    expect(stack).toContain('infolinksMayServe');
    expect(stack).not.toContain('PremiumPublisherFrame');
    expect(stack).toContain('settings.adsenseAccountApproved === true');
    expect(stack).toContain('settings.monetagAccountApproved === true');
    expect(play).not.toContain('<AdsterraNativeBanner');
  });
  it("prevents an extra root ad placement on /play", () => {
    const root = source("src/routes/__root.tsx");
    expect(root).toContain('pathname === "/play" || hideBottomNav');
    expect(root).toContain("window.location.replace(window.location.href)");
    expect(root).toContain("__ilwirInfolinksLoaded");
    expect(root).not.toContain("<ConsentBanner enabled />");
    expect(source("src/components/play/PlaySponsorSection.tsx")).toContain('refetchInterval: 45_000');
  });
  it("validates admin writes with an allowlist and exposes three independent toggles", () => {
    const admin = source("src/routes/admin.sponsors.tsx");
    const backend = source("src/lib/play-page.functions.ts");
    for(const name of NETWORK_ORDER)expect(admin).toContain('ad-network-toggle-');
    expect(admin).toContain('saveKey("ad_networks_enabled"');
    expect(admin).toContain('saveKey("infolinks_pid"');
    expect(admin).toContain('saveKey("infolinks_account_approved"');
    expect(backend).toContain('data.key === "ad_networks_enabled"');
    expect(backend).toContain('data.key === "infolinks_pid"');
    expect(backend).toContain('data.key === "infolinks_ads_enabled"');
  });
});
