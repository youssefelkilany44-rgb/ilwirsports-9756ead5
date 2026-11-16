import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import React from "react";
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#fixture">{children}</a>,
}));
import { GoldenWeekTeaser } from "@/components/sessions/GoldenWeekTeaser";
import { LocaleStoreProvider } from "@/lib/i18n";

const sessions = readFileSync("src/lib/sessions.functions.ts","utf8");
const week = readFileSync("src/components/sessions/GoldenWeekTeaser.tsx","utf8");
const card = readFileSync("src/components/cards/PremiumSessionCard.tsx","utf8");
const hero = readFileSync("src/components/sessions/GoldenHeroStrip.tsx","utf8");
const badge = readFileSync("src/components/sessions/GoldenBadge.tsx","utf8");
const localeSource = readFileSync("src/lib/i18n.tsx","utf8");
const award = readFileSync("src/routes/api/public/hooks/golden-session-award.ts","utf8");
const tier = readFileSync("supabase/migrations/20260823140000_golden_session_tier_bonus.sql","utf8");

describe("Spec036 A191–A195 Golden Week public feed truth and metallic highlights",()=>{
 it("nearby projection includes the DB golden truth (the missing fields causing the false NONE LIVE)",()=>{
  const start=sessions.indexOf('export const listNearbySessions');
  const end=sessions.indexOf('const { data: rows, error } = await q;',start);
  const source=sessions.slice(start,end);
  expect(source).toMatch(/\.from\("sessions"\)[\s\S]*?is_golden,golden_source/);
  expect(source).toContain('.gt("end_at", new Date().toISOString())');
  expect(source).toContain('.neq("status", "cancelled")');
 });
 it("teaser shows a real upcoming Golden session, not a false NONE LIVE, and never invents picks",()=>{
  const html=renderToString(<LocaleStoreProvider initial="en"><GoldenWeekTeaser sessions={[
    {id:"real-gold",title:"RSX",is_golden:true},
    {id:"ordinary",title:"Ordinary",is_golden:false},
  ]} /></LocaleStoreProvider>);
  expect(html).toContain("1 picked");
  expect(html).toContain("RSX");
  expect(html).not.toContain("No picks shown");
  expect(html).not.toContain("Ordinary");
  expect(week).toContain('s.is_golden === true');
  expect(week).toContain('mounted && !reduced');
 });
 it("only genuinely Golden cards receive metallic and one-shot reduced-motion-safe cues",()=>{
  expect(card).toContain('const isGolden = s.is_golden === true && !isPast');
  expect(card).toContain('isGolden && <GoldenBadge size="sm" showTooltip />');
  expect(card).toContain('isGolden && "border-amber-300/65');
  expect(card).toContain('goldenMotionReady && !reduce && (');
  expect(card).toContain('animation: "ilwir-shimmer-sweep 1.2s ease-out 1 forwards"');
  expect(localeSource).toContain('"sessions.golden.noneLive": "Tiada pilihan dipaparkan"');
  expect(localeSource).not.toContain('"sessions.golden.noneLive": "Tiada yang langsung"');
  expect(card).not.toContain('isGolden = s.ai_pick');
 });
 it("premium detail and header explain real non-host attendance XP, without changing the awarder",()=>{
  expect(hero).toContain("Golden attendance XP is for verified non-host players.");
  expect(hero).toContain("+60 XP");
  expect(hero).toContain("Plus / Pro / Elite: +30 additional XP if eligible");
  expect(hero).toContain("awarded after session end");
  expect(hero).toContain("by verified region");
  expect(badge).toContain("+60 XP after eligible non-host attendance");
  expect(award).toContain("const GOLDEN_XP = 60");
  expect(award).toContain('rpc("golden_session_eligible_attendees"');
  expect(tier).toContain("floor(_base * 0.5)");
 });
 it("global golden picker selection stays server-owned, never inferred from VIP flags",()=>{
  const picker=readFileSync("src/routes/api/public/hooks/golden-session-pick.ts","utf8");
  expect(picker).toContain('goldenRegionKey');
  expect(picker).toContain('is_golden: true, golden_source: "auto"');
  expect(card).not.toContain("isGolden = s.featured");
 });
});
