import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { getPublicMatchdayFacts, publicReviewHost } from "@/lib/session-review/public-matchday-facts.server";

function fakeClient() {
 const tables:any[]=[];
 const db={from:vi.fn((table:string)=>{
  tables.push(table);
  const q:any={};
  let isVenue=false;
  q.select=()=>q;
  q.eq=(k:string)=>{if(k==="venue_id")isVenue=true;return q};
  q.lt=()=>q;
  q.in=()=>q;
  q.order=()=>q;
  q.limit=()=>q;
  q.maybeSingle=()=>Promise.resolve({data:{is_public:true,display_name:"Public Host",avatar_url:"https://example.com/host.jpg"},error:null});
  q.then=(resolve:any,reject:any)=>Promise.resolve(
   table==="sessions"?{count:isVenue?2:41,error:null}:
   table==="session_participants"?{count:7,error:null}:
   table==="attendance_proofs"?{data:[
    {user_id:"player1",decision:"accept",created_at:"2026-11-11T21:00:00Z"},
    {user_id:"player1",decision:"review",created_at:"2026-11-11T22:00:00Z"},
    {user_id:"player2",decision:"accept",created_at:"2026-11-11T21:15:00Z"}
   ],error:null}:{count:null,error:null}
  ).then(resolve,reject);
  return q;
 })};
 return {db,tables};
}

describe("Spec036 A70–A74 public matchday facts",()=>{
 it("does not disclose private hosts or unsafe avatars",()=>{
  expect(publicReviewHost({is_public:false,display_name:"Secret",avatar_url:"https://foo"})).toBeNull();
  expect(publicReviewHost({is_public:true,display_name:"Visible",avatar_url:"javascript:alert(1)"}))
    .toEqual({name:"Visible",avatar_url:null});
  expect(publicReviewHost({is_public:true,display_name:" Host ",avatar_url:"https://example.com/x"}))
    .toEqual({name:"Host",avatar_url:"https://example.com/x"});
 });
 it("never queries privileged roster information in an anonymous-only context",async()=>{
  const {db,tables}=fakeClient();
  expect(await getPublicMatchdayFacts(db,{id:"s"},false)).toBeNull();
  expect(tables).toEqual([]);
 });
 it("returns aggregate-only public session facts without counting downgraded proofs",async()=>{
  const {db,tables}=fakeClient();
  const facts=await getPublicMatchdayFacts(db,{
    id:"session1",host_id:"host1",venue_id:"venue1",start_at:"2026-11-12T12:00:00Z",
    capacity:30,fee_cents:500,currency:"MYR",description:"Bring shoes",
  },true);
  expect(facts).toMatchObject({
    host:{name:"Public Host",avatar_url:"https://example.com/host.jpg"},
    hosted_completed:41,venue_prior_completed:2,joined_count:7,verified_count:1,
    capacity:30,fee_cents:500,currency:"MYR",host_instructions:"Bring shoes",
  });
  expect(tables).toContain("attendance_proofs");
  expect(JSON.stringify(facts)).not.toContain("player1");
  expect(JSON.stringify(facts)).not.toContain("user_id");
  expect(publicReviewHost({is_public:true,display_name:"Pro Host",avatar_url:"https://example.com/pro.jpg",display_tier:"pro"}))
    .toMatchObject({name:"Pro Host",tier:"pro"});
  expect(publicReviewHost({is_public:false,display_name:"Private Pro",display_tier:"pro"})).toBeNull();
 });
 it("never prints false zero when the venue key or host is absent",async()=>{
  const {db}=fakeClient();
  const facts=await getPublicMatchdayFacts(db,{id:"session1"},true);
  expect(facts?.venue_prior_completed).toBeNull();
  expect(facts?.hosted_completed).toBeNull();
  expect(facts?.host).toBeNull();
 });
 it("preserves authored editorial body and shows only public statistics in a separate section",()=>{
  const reader=readFileSync("src/components/reviews/SessionReviewPublicReader.tsx","utf8");
  const fetcher=readFileSync("src/lib/session-reviews.functions.ts","utf8");
  expect(reader).toContain('data-testid="public-session-facts"');
  expect(reader).toContain('tier={recap.publicFacts.host.tier ?? "free"}');
  expect(reader).toContain('tier={player.tier ?? "free"}');
  expect(reader).toContain("Who joined and who checked in");
  expect(reader).toContain("Joined places are registrations, not proof of attendance.");
  expect(readFileSync("src/lib/session-review/public-matchday-facts.server.ts","utf8")).toContain("p.is_public !== true");
  expect(reader).toContain("publicArticle.body_md");
  expect(fetcher).toContain("getPublicMatchdayFacts(db, session as any, hasServiceKey)");
  expect(fetcher).toContain('visibility ?? "").toLowerCase() !== "public"');
  expect(reader).not.toContain("Who is coming");
  expect(reader).not.toContain("41 sessions hosted on ILWIR");
 });
});
