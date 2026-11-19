// @vitest-environment node
import {describe,expect,it,vi} from "vitest";
import {readFileSync} from "node:fs";
vi.mock("@tanstack/react-start",()=>({
  createServerFn:()=>{const api:any={
    middleware:()=>api,inputValidator:()=>api,handler:(fn:any)=>fn,
  };return api},
}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
import {hostRecapEditAllowed,hostRecapWordCount,validateHostRecap} from "@/lib/session-recap-authoring-policy";
import {readHostRecapScoped,saveHostRecapScoped} from "@/lib/session-recap-authoring.functions";

const SID="246080c3-be24-47e6-81e2-5f83a8ca6875";
const HOST="7c6fc75a-94d0-444e-aa78-57f02f76600a";
const OTHER="8a5d83e3-9193-4dc1-a3c3-f11dc6ef1a7d";
const NOW=new Date("2026-11-19T15:00:00.000Z");
const story="We hosted a friendly football match at the venue listed on the session page. Players arrived early and warmed up together. Both teams rotated fairly, the captains communicated changes clearly, and we finished at the scheduled time.";
const session={id:SID,host_id:HOST,visibility:"public",status:"scheduled",
  end_at:"2026-11-17T12:00:00.000Z",recap_text:null as string|null};

function fakeDB(initial:Partial<typeof session>={},options:{error?:boolean,conflict?:boolean,auditError?:boolean}={}){
 const row={...session,...initial};
 const calls:Array<[string,unknown,unknown?]>=[];
 let inserted=0;
 let active:any=undefined;
 const query={
   select:(_cols:string)=>query,
   eq:(key:string,value:unknown)=>{calls.push(["eq",key,value]);active ??={};active[key]=value;return query},
   is:(key:string,value:unknown)=>{calls.push(["is",key,value]);active ??={};active[key]=value;return query},
   lte:(key:string,value:unknown)=>{calls.push(["lte",key,value]);active ??={};active.__endCutoff=value;return query},
   async maybeSingle(){
     if(options.error)return{data:null,error:{message:"db error"}};
     if(active?.__update){
       const matches=!options.conflict && active.id===row.id &&
         active.host_id===row.host_id && active.visibility===row.visibility &&
         active.status===row.status && active.recap_text===row.recap_text &&
         Date.parse(row.end_at)<=Date.parse(String(active.__endCutoff));
       if(!matches)return{data:null,error:null};
       row.recap_text=active.__update.recap_text;return{data:{id:row.id},error:null};
     }
     return {data:row,error:null};
   },
   update:(patch:any)=>{active={__update:patch};calls.push(["update",patch]);return query},
 };
 const db={
   from(table:string){
     calls.push(["from",table]);
     active=undefined;
     if(table==="sessions")return query;
     if(table==="session_change_log")return{
       async insert(payload:any){inserted++;calls.push(["audit",payload]);return{error:options.auditError?{message:"fail"}:null}}
     };
     throw new Error("Unexpected table "+table);
   }
 };
 return {db,calls,row,getAudits:()=>inserted};
}

describe("Spec036 R220 host-authored session recap",()=>{
 it("requires a finished, public, non-cancelled session and the real host",()=>{
   expect(hostRecapEditAllowed(session,HOST,NOW)).toEqual({ok:true});
   expect(hostRecapEditAllowed(session,OTHER,NOW)).toEqual({ok:false,reason:"not_host"});
   expect(hostRecapEditAllowed({...session,visibility:"private"},HOST,NOW)).toEqual({ok:false,reason:"not_public"});
   expect(hostRecapEditAllowed({...session,status:"cancelled"},HOST,NOW)).toEqual({ok:false,reason:"cancelled"});
   expect(hostRecapEditAllowed({...session,end_at:"2026-12-01T00:00:00Z"},HOST,NOW)).toEqual({ok:false,reason:"not_ended"});
 });
 it("validates public consent, 25-word minimum, plain text and contact privacy",()=>{
   expect(hostRecapWordCount("one two three")).toBe(3);
   expect(validateHostRecap(story,false)).toEqual({ok:false,reason:"no_public_consent"});
   expect(validateHostRecap("short",true)).toEqual({ok:false,reason:"too_short"});
   expect(validateHostRecap(story+" contact me at host@example.com",true)).toEqual({ok:false,reason:"personal_contact"});
   expect(validateHostRecap(story+" <script>alert(1)</script>",true)).toEqual({ok:false,reason:"html_markup"});
   expect(validateHostRecap(story+" x".repeat(4000),true)).toEqual({ok:false,reason:"too_long"});
   expect(validateHostRecap(story,true)).toMatchObject({ok:true,words:hostRecapWordCount(story)});
   expect(validateHostRecap("",true,true)).toEqual({ok:true,text:null,words:0});
 });
 it("does not reveal the host's note to a player or anonymous viewer",async()=>{
   const {db}=fakeDB({recap_text:story});
   expect(await readHostRecapScoped(db,OTHER,SID,NOW)).toEqual({ok:false,reason:"not_host"});
   expect(await readHostRecapScoped(db,"",SID,NOW)).toEqual({ok:false,reason:"not_host"});
   expect(await readHostRecapScoped(db,HOST,SID,NOW)).toEqual({ok:true,text:story,words:hostRecapWordCount(story)});
 });
 it("writes exactly one scoped recap and only aggregates to the change log",async()=>{
   const {db,calls,row,getAudits}=fakeDB();
   const res=await saveHostRecapScoped(db,HOST,{
     session_id:SID,text:story,expected_text:null,public_consent:true,retract:false,
   },NOW);
   expect(res).toMatchObject({ok:true,auditRecorded:true,retracted:false});
   expect(row.recap_text).toBe(story);
   expect(getAudits()).toBe(1);
   expect(calls).toContainEqual(["eq","host_id",HOST]);
   expect(calls).toContainEqual(["eq","visibility","public"]);
   expect(calls).toContainEqual(["lte","end_at",NOW.toISOString()]);
   expect(calls).toContainEqual(["is","recap_text",null]);
   const audit=calls.find(x=>x[0]==="audit")?.[1];
   expect(JSON.stringify(audit)).not.toContain(story);
   expect(JSON.stringify(audit)).toContain("Host published an authentic public match recap");
   expect(calls.map(x=>x[1])).not.toContain("session_participants");
   expect(calls.map(x=>x[1])).not.toContain("participant_payments");
 });
 it("does not write when stale, unauthorized, private or not ended",async()=>{
   for (const [overrides,user] of [
     [{},OTHER],[{visibility:"private"},HOST],[{status:"cancelled"},HOST],
     [{end_at:"2026-12-01T00:00:00Z"},HOST]
   ] as const){
     const {db,row,getAudits}=fakeDB(overrides);
     const res=await saveHostRecapScoped(db,user,{
       session_id:SID,text:story,expected_text:null,public_consent:true,retract:false,
     },NOW);
     expect(res.ok).toBe(false);
     expect(row.recap_text).toBeNull();
     expect(getAudits()).toBe(0);
   }
   const conflict=fakeDB({recap_text:"a prior note"});
   expect(await saveHostRecapScoped(conflict.db,HOST,{
     session_id:SID,text:story,expected_text:null,public_consent:true,retract:false,
   },NOW)).toEqual({ok:false,reason:"conflict"});
   const race=fakeDB({}, {conflict:true});
   expect(await saveHostRecapScoped(race.db,HOST,{
     session_id:SID,text:story,expected_text:null,public_consent:true,retract:false,
   },NOW)).toEqual({ok:false,reason:"conflict"});
 });
 it("supports host retraction without deleting session, participant, review or payment rows",async()=>{
   const {db,row,getAudits}=fakeDB({recap_text:story});
   const result=await saveHostRecapScoped(db,HOST,{
     session_id:SID,text:"",expected_text:story,public_consent:true,retract:true,
   },NOW);
   expect(result).toMatchObject({ok:true,retracted:true,words:0});
   expect(row.recap_text).toBeNull();
   expect(getAudits()).toBe(1);
 });
 it("wires a real host-only edit surface and keeps the story indexing separate",()=>{
   const section=readFileSync("src/components/sessions/HostToolsSection.tsx","utf8");
   const route=readFileSync("src/routes/sessions.$sessionId.tsx","utf8");
   const editor=readFileSync("src/components/sessions/HostRecapEditor.tsx","utf8");
   const server=readFileSync("src/lib/session-recap-authoring.functions.ts","utf8");
   expect(section).toContain("if (!isHost) return null");
   expect(section).toContain("recapEligible && recapSessionId");
   expect(route).toContain('recapEligible={s.visibility === "public" && s.status !== "cancelled"');
   expect(route).toContain('Date.parse(s.end_at) <= Date.now()');
   expect(server).toContain("requireSupabaseAuth");
   expect(server).toContain('createServerFn({method:"POST"})');
   expect(server).toContain('.eq("host_id",userId)');
   expect(server).toContain('.lte("end_at",now.toISOString())');
   expect(editor).toContain('I am the actual host.');
   expect(editor).toContain('public_consent:true');
   expect(editor).toContain('Read public recap');
   expect(editor).not.toContain("articles");
   expect(editor).not.toContain("indexable: true");
 });
});
