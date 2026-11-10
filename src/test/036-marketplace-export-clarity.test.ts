import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { summarizeMarketplaceReadiness } from "@/lib/store/marketplace-readiness-summary";

const file = (name: string) => readFileSync(resolve(process.cwd(), name), "utf8");

describe("Spec036 A41: seller worksheet honesty and exact risk counts", () => {
  it("uses OR rejection risk, not min() on disjoint platform readiness sets", () => {
    expect(summarizeMarketplaceReadiness([
      {readyForTikTok:true,readyForShopee:false},
      {readyForTikTok:false,readyForShopee:true},
      {readyForTikTok:true,readyForShopee:true},
      {readyForTikTok:false,readyForShopee:false},
    ])).toEqual({total:4,readyTikTok:2,readyShopee:2,rejected:3});
  });
  it("correctly reports 22 scoped and 0 ready as 22 at risk", () => {
    const rows=Array.from({length:22},()=>({readyForTikTok:false,readyForShopee:false}));
    expect(summarizeMarketplaceReadiness(rows)).toEqual({
      total:22,readyTikTok:0,readyShopee:0,rejected:22,
    });
  });
  it("does not invent risk when every row meets both platform checks", () => {
    expect(summarizeMarketplaceReadiness([{readyForTikTok:true,readyForShopee:true}]))
      .toEqual({total:1,readyTikTok:1,readyShopee:1,rejected:0});
    expect(summarizeMarketplaceReadiness([]).rejected).toBe(0);
  });
  it("explains zero ready rows and Rejected sheet; identifies linked vs embedded images", () => {
    const ui=file("src/components/store/MarketplacePreflightPanel.tsx");
    expect(ui).toContain("summarizeMarketplaceReadiness(audits)");
    expect(ui).toContain('res.rowCount === 0');
    expect(ui).toContain("no upload-ready");
    expect(ui).toContain("Rejected sheet");
    expect(ui).toContain("Product images are exported as verified links, not embedded picture files.");
    expect(ui).toContain("Media Centre");
    expect(ui).toContain("An XLSX download is not confirmation of a successful seller import.");
    expect(ui).toContain("exportStoreParcels({");
    const server=file("src/lib/store/parcel-export.functions.ts");
    expect(server).toContain("buildMarketplaceWorkbook(");
    expect(server).toContain("loadMarketplaceTemplateBytes(format)");
  });
});
