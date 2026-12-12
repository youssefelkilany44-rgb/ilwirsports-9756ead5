// @vitest-environment node
import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {
  describePublicCitySessions,buildDataDrivenCityLandingHead,
} from "@/lib/city-seo-content";

const description = (head:ReturnType<typeof buildDataDrivenCityLandingHead>)=>
  (head.meta as Array<{name?:string;content?:string}>).find(x=>x.name==="description")?.content;
const robots = (head:ReturnType<typeof buildDataDrivenCityLandingHead>)=>
  (head.meta as Array<{name?:string;content?:string}>).find(x=>x.name==="robots")?.content;
// A city page with no editorial entry, so the session-derived rules apply.
const base = {
  path:"/padel-subang",title:"Futsal in Kuala Lumpur | ILWIR SPORTS",
  sport:"Futsal",city:"Kuala Lumpur",
};
const source=(name:string)=>readFileSync("src/routes/"+name+".tsx","utf8");

describe("Spec036 R226 source-backed city snippets across all legacy city pages",()=>{
 it("reports no currently SHOWN sessions honestly when the public aggregate is zero or unavailable",()=>{
   const noSessions={count:0,priceRanges:[]};
   for(const input of [noSessions,null,undefined,{count:-2,priceRanges:[]}]){
     const result=describePublicCitySessions("Futsal","Kuala Lumpur",input);
     expect(result).toContain("No upcoming public futsal sessions are shown in Kuala Lumpur right now");
     expect(result).not.toContain("fees");
     expect(result).not.toContain("court");
     expect(result.length).toBeLessThanOrEqual(160);
   }
 });
 it("keeps an indexable city with public clubs but zero sessions free of invented sessions and fee promises",()=>{
   const head=buildDataDrivenCityLandingHead({
     ...base,data:{summary:{count:0,priceRanges:[]},
       sessions:[],clubs:[{name:"Actual public club"}],profiles:[]},
   });
   expect(robots(head)).toBeUndefined();
   const desc=description(head)??"";
   expect(desc).toContain("No upcoming public futsal sessions");
   expect(desc).not.toContain("current listings and fees");
   expect(head.meta).toContainEqual({property:"og:description",content:desc});
   expect(head.meta).toContainEqual({name:"twitter:description",content:desc});
 });
 it("marks an actually empty landing noindex without fabricating site inventory",()=>{
   const head=buildDataDrivenCityLandingHead({
     ...base,data:{summary:{count:0,priceRanges:[]},
       sessions:[],clubs:[],profiles:[],tournaments:[]},
   });
   expect(robots(head)).toBe("noindex, follow");
   expect(description(head)).toContain("No upcoming public futsal sessions");
 });
 it("reports exact upcoming counts, and mentions listed fees ONLY if real fee aggregate exists",()=>{
   const free={count:1,priceRanges:[]};
   const fee={count:4,priceRanges:[{currency:"MYR",count:3,minFeeCents:500,maxFeeCents:1800}]};
   expect(describePublicCitySessions("Badminton","Petaling Jaya",free))
     .toContain("1 upcoming public badminton session is listed in Petaling Jaya");
   expect(describePublicCitySessions("Badminton","Petaling Jaya",free)).not.toContain("listed fees");
   const desc=describePublicCitySessions("Futsal","Kuala Lumpur",fee);
   expect(desc).toContain("4 upcoming public futsal sessions are listed in Kuala Lumpur");
   expect(desc).toContain("listed fees");
   expect(desc).not.toContain("MYR 5"); // no guessed representative price
   expect(desc.length).toBeLessThanOrEqual(160);
   const populated=buildDataDrivenCityLandingHead({
     ...base,data:{summary:fee,sessions:[{slug:"actual"}]},
   });
   expect(robots(populated)).toBeUndefined();
   expect(description(populated)).toBe(desc);
   expect(populated.links).toContainEqual({rel:"canonical",href:"https://ilwirsports.app/padel-subang"});
 });
 it("removes all seven stale hard-coded claims without changing route identity or live data source",()=>{
   const routes=["futsal-kuala-lumpur","badminton-kuala-lumpur",
     "football-kuala-lumpur","football-selangor","football-johor",
     "badminton-petaling-jaya","padel-subang"];
   for(const route of routes){
     const file=source(route);
     expect(file).toContain("buildDataDrivenCityLandingHead");
     expect(file).toContain("getCitySeoData");
     expect(file).toContain("LiveSportCityLanding");
     expect(file).not.toContain("Browse current public");
     expect(file).not.toContain("description:");
   }
 });
});
