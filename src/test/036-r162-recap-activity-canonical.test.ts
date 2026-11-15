import { describe, expect, it } from "vitest";
import { summarizeRecapXp } from "@/lib/session-recap-activity.functions";
import { buildAutoRecapOnSessionEnd } from "@/lib/recap-auto.server";

const SESSION = "ac41c1ef-5a9a-4524-9087-c55d52cefe61";
const SLUG = "sunday-fun-in-the-sun-15th-nov-11vs11-social-football-sabr-lions-shukr-warriors";

describe("Spec036 R162 recap truth and canonical URL",()=>{
  it("aggregates only real session-linked ledger XP; keeps voting/review/RSVP distinct",()=>{
    const rows=[
      {reason:"session_joined",ref_type:"session",amount:20},
      {reason:"session_joined",ref_type:"session",amount:20},
      {reason:"session_hosted",ref_type:"session",amount:80},
      {reason:"review_submitted",ref_type:"session_review",amount:10},
      {reason:"mvp_award",ref_type:"mvp_vote",amount:5},
      {reason:"mvp_award",ref_type:"mvp_vote",amount:5},
      {reason:"mvp_award",ref_type:"mvp_win",amount:120},
      {reason:"session_joined",ref_type:"product",amount:10000},
      {reason:"session_joined",ref_type:"session",amount:Number.NaN},
    ];
    const result=summarizeRecapXp(rows);
    expect(result.totalXp).toBe(260);
    expect(result.events.find(x=>x.reason.includes("Joined"))).toMatchObject({count:2,xp:40});
    expect(result.events.find(x=>x.reason.includes("review"))).toMatchObject({count:1,xp:10});
    expect(result.events.find(x=>x.reason.includes("ballot"))).toMatchObject({count:2,xp:10});
    expect(result.events.find(x=>x.reason.includes("winner"))).toMatchObject({count:1,xp:120});
  });
  it("does not manufacture zero from a truncated/error query",()=>{
    expect(summarizeRecapXp([])).toEqual({totalXp:0,events:[]});
    expect(summarizeRecapXp([{reason:null,ref_type:null,amount:12}])).toEqual({totalXp:0,events:[]});
  });
  it("prefers the unique stored premium title slug, preserving UUID fallback",()=>{
    const common={id:SESSION,title:"Sunday Fun in the Sun",end_at:"2026-11-15T08:00:00Z",visibility:"public",now:Date.parse("2026-11-16T00:00:00Z")};
    expect(buildAutoRecapOnSessionEnd({...common,slug:SLUG}).path).toBe("/sessions/"+SLUG+"/recap");
    expect(buildAutoRecapOnSessionEnd(common).path).toBe("/sessions/"+SESSION+"/recap");
    expect(buildAutoRecapOnSessionEnd({...common,slug:"invalid_slug"}).path).toBe("/sessions/"+SESSION+"/recap");
  });
  it("does not make a private or cancelled recap indexable",()=>{
    const common={id:SESSION,slug:SLUG,title:"Sunday Fun",end_at:"2026-11-15T08:00:00Z",now:Date.parse("2026-11-16T00:00:00Z")};
    expect(buildAutoRecapOnSessionEnd({...common,visibility:"private"}).eligible).toBe(false);
    expect(buildAutoRecapOnSessionEnd({...common,visibility:"public",status:"cancelled"}).eligible).toBe(false);
  });
});
