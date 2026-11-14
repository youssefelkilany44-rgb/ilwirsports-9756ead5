import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildWhatsAppListText } from "@/lib/lineup/whatsapp-list";
import { withSplitHalvesWhatsAppDetails } from "@/lib/sessions/split-halves-whatsapp-share";
import { outsideForecastHorizon, forecastPendingCopy, VENUE_AIR_HORIZON_DAYS, VENUE_WEATHER_HORIZON_DAYS } from "@/lib/weather-forecast-horizon";
import type { SplitHalvesConfig } from "@/lib/sessions/split-halves";

const config: SplitHalvesConfig = {
  enabled: true, halves_count: 2, currency: "MYR", segment_minutes_note: 25,
  tiers: [{ halves: 1, price_cents: 1200 }, { halves: 2, price_cents: 1800 }],
};
const read = (p: string) => readFileSync(p,"utf8");
describe("Spec036 R95 owner comments 1–15, opt-in session and UI safety", () => {
  it("preserves 1H/FULL package selection in WhatsApp while retaining tick state", () => {
    const text = buildWhatsAppListText({
      title:"Run It Back",dayLabel:"Thu 3 Dec",timeLabel:"18:24",hostName:"YUSUF",
      teams:[{name:"Team Gold",slots:[
        {label:"ST",displayName:"Khyou",tick:{symbol:"⏳",label:"Awaiting payment"},packageLabel:"1H"},
        {label:"GK",displayName:"YUSUF",tick:{symbol:"✅",label:"Paid"},packageLabel:"FULL"},
        {label:"LB",displayName:null,tick:null},
      ]}],
      joinPath:"/join/run-it-back-5s-ok",origin:"https://ilwirsports.app",
    });
    expect(text).toContain("ST  Khyou ⏳ (Awaiting payment · 1H)");
    expect(text).toContain("GK  YUSUF ✅ (FULL)");
    expect(text).toContain("LB  open");
    expect(text).not.toMatch(/@|\+60 /);
    const share = withSplitHalvesWhatsAppDetails(text,config,{"x":"1H","y":"FULL"});
    expect(share).toContain("1H RM12.00 · FULL RM18.00");
    expect(share).not.toContain("2H");
    expect(share).toContain("Current picks: 1H × 1 · FULL × 1");
    expect(share).toContain("host confirms rotation");
  });

  it("legacy WhatsApp message is byte-for-byte unchanged when mode is off", () => {
    const text="Host lineup\nTeam Gold\nJoin: https://ilwirsports.app/join/example";
    expect(withSplitHalvesWhatsAppDetails(text,null,{"u":"FULL"})).toBe(text);
  });

  it("does not count or print any private IDs in the package summary", () => {
    const text = withSplitHalvesWhatsAppDetails("Approved roster", config, {"private-user-id":"FULL"});
    expect(text).not.toContain("private-user-id");
    expect(text).toContain("FULL × 1");
  });

  it("distinguishes forecast not published from service outage without guessing conditions", () => {
    const now = Date.UTC(2026,10,15,5);
    const match = "2026-12-03T10:24:00.000Z";
    expect(outsideForecastHorizon(match,VENUE_WEATHER_HORIZON_DAYS,now)).toBe(true);
    expect(outsideForecastHorizon(match,VENUE_AIR_HORIZON_DAYS,now)).toBe(true);
    expect(outsideForecastHorizon("2026-11-17T10:24:00Z",VENUE_WEATHER_HORIZON_DAYS,now)).toBe(false);
    expect(forecastPendingCopy("weather")).toMatch(/closer to matchday/);
    expect(forecastPendingCopy("air")).toMatch(/closer to matchday/);
  });

  it("bypasses flat-fee badge in opt-in mode, never affects legacy display", () => {
    const route = read("src/routes/sessions.$sessionId.tsx");
    expect(route).toContain('hideGroups={SPLIT_HALVES_RELEASE_ENABLED && (splitConfigLoading || splitConfigError || !!splitConfig) ? ["payment"] : undefined}');
    expect(route).toContain("<SplitHalvesPriceChips config={splitConfig}");
    const price = read("src/components/sessions/SplitHalvesPriceChips.tsx");
    expect(price).toContain("if (!config) return null;");
    expect(price).toContain("splitHalvesTierLabel(tier.halves, config.halves_count)");
  });

  it("a host subpanel failure does not hide unrelated host operations", () => {
    const route = read("src/routes/sessions.$sessionId.tsx");
    for (const section of ["host-attendance","host-quick-actions","host-session-manage","host-invites"])
      expect(route).toContain('section="' + section + '"');
  });

  it("clears viewer-only payment/package UI cache when leave is confirmed", () => {
    const route = read("src/routes/sessions.$sessionId.tsx");
    const leave=route.slice(route.indexOf("async function doLeave()"),route.indexOf("async function doCancel()"));
    expect(leave).toContain('if (result?.ok !== true || result?.notFound === true)');
    expect(leave.indexOf('setPaymentChoiceOpen(false)')).toBeGreaterThan(leave.indexOf('if (result?.ok !== true'));
    expect(leave).toContain('qc.removeQueries({ queryKey: ["my-payment", sessionId] })');
    expect(leave).toContain('qc.removeQueries({ queryKey: ["session-split-booking", sessionId] })');
    expect(leave).not.toContain("participant_payments.delete");
  });

  it("marks selected bench spot with tick and keeps pending marker tiny", () => {
    const pitch=read("src/components/lineup/LineupPitch.tsx");
    expect(pitch).toContain('selected?.teamIndex === teamIndex && selected.slot === "SUB" ? "✓" : "+"');
    expect(pitch).toContain("motion-safe:animate-[bounce_2.2s_ease-in-out_infinite]");
  });

  it("keeps referral poster separate from host WhatsApp lineup", () => {
    const route=read("src/routes/sessions.$sessionId.tsx");
    expect(route).toContain("Invite your squad · Earn Builder XP");
    expect(route).toContain("<PlayerShareSheet");
    expect(route).toContain("<ShareLineupButton shareText={lineupText} />");
  });
});
