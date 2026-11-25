import {beforeEach,describe,expect,it,vi} from "vitest";
import {z} from "zod";
import * as admin from "@/lib/mcp/tools/_admin";
import profile from "@/lib/mcp/tools/get-my-profile";
import summary from "@/lib/mcp/tools/get-my-profile-summary";
import contact from "@/lib/mcp/tools/get-my-account-contact-status";
import notifications from "@/lib/mcp/tools/get-my-notifications-summary";
import markRead from "@/lib/mcp/tools/mark-notifications-read";
import {safeNotificationLink} from "@/lib/mcp/tools/_notification-contracts";
const uid="b39cfe1b-d2b8-4ff4-96ea-13cf7891a630";
const id="84091a15-d2af-4db1-aa0c-7d11b85f7161";
const ctx={isAuthenticated:()=>true,getUserId:()=>uid,getUserEmail:()=>"fixture@example.invalid",getToken:()=>"fixture"} as any;
const profileRow={id:uid,username:"fixture",display_name:"Fixture",avatar_url:null,city:"KL",is_verified:true,onboarded:true};
const privateRow={gender:"male",phone:"+60123456789",phone_verified_at:null,allow_ai_calls:false};
const notice={id,type:"session_reminder",title:"Fixture",body:null,link:"/sessions",read_at:null,created_at:"2026-11-24T12:00:00Z"};
const success=(data:unknown)=>({data,error:null});
const failure={data:null,error:{message:"PRIVATE_DATABASE_ERROR"}};
const calls:Array<{table:string,method:string,args:unknown[]}>=[];
let queued:Record<string,unknown[]>;
function makeClient(responses:Record<string,unknown[]>,rpcs:Record<string,unknown>={}){
  queued=Object.fromEntries(Object.entries(responses).map(([k,v])=>[k,[...v]]));
  return {
    rpc:vi.fn(async(name:string,args?:unknown)=>{calls.push({table:"rpc",method:name,args:[args]});return rpcs[name]??success(null);}),
    from:vi.fn((table:string)=>{
      const res=queued[table]?.shift()??success([]);
      const q:any={};
      for(const method of ["select","eq","is","order","limit","in","update","or"]){
        q[method]=(...args:unknown[])=>{calls.push({table,method,args});return q;};
      }
      q.maybeSingle=async()=>res;
      q.then=(resolve:(v:unknown)=>unknown)=>Promise.resolve(res).then(resolve);
      return q;
    }),
  } as any;
}
const result=async(tool:any,input:unknown={},context=ctx)=>await tool.handler(input,context) as any;
const validate=(tool:any,r:any)=>expect(z.object(tool.outputSchema).strict().safeParse(r.structuredContent).success).toBe(true);
beforeEach(()=>{vi.restoreAllMocks();calls.length=0;});
describe("Own-account typed MCP profiles and contact",()=>{
  it("returns typed profile and canonical tier only for the verified identity",async()=>{
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({profiles:[success({...profileRow,display_tier:"stale"})]},{get_active_membership_tier:success("pro")}));
    const r=await result(profile);validate(profile,r);
    expect(r.structuredContent.profile.display_tier).toBe("pro");
    expect(JSON.parse(r.content[0].text)).toEqual(r.structuredContent.profile);
    expect(calls).toContainEqual({table:"profiles",method:"eq",args:["id",uid]});
  });
  it("rejects a mismatched profile row and never exposes raw DB errors",async()=>{
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({profiles:[success({...profileRow,id:"other"})]}));
    expect((await result(profile)).structuredContent.error.code).toBe("backend_contract_error");
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({profiles:[failure]}));
    const r=await result(profile);expect(r.structuredContent.error.code).toBe("profile_read_failed");expect(JSON.stringify(r)).not.toContain("PRIVATE_DATABASE_ERROR");
  });
  it("returns only owner contact status in profile summary, no raw email/phone",async()=>{
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({profiles:[success(profileRow)]},{get_my_profile_sensitive_fields:success([privateRow]),get_active_membership_tier:success("pro")}));
    const r=await result(summary);validate(summary,r);
    expect(r.structuredContent.contact_status).toEqual({phone:"unverified",email:"present"});
    expect(JSON.stringify(r)).not.toContain(privateRow.phone);expect(JSON.stringify(r)).not.toContain("fixture@example.invalid");
  });
  it("masks own contact by default and explicitly supports reveal without inventing verification",async()=>{
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({},{get_my_profile_sensitive_fields:success([privateRow])}));
    const masked=await result(contact,{});validate(contact,masked);
    expect(masked.structuredContent.phone.value).not.toBe(privateRow.phone);
    expect(masked.structuredContent.email.value).not.toBe("fixture@example.invalid");
    const revealed=await result(contact,{reveal:true});validate(contact,revealed);
    expect(revealed.structuredContent.phone.value).toBe(privateRow.phone);expect(revealed.structuredContent.phone.verified).toBe(false);
  });
  it("rejects malformed verification timestamps instead of claiming verification",async()=>{
    for(const tool of [contact,summary]){
      vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({profiles:[success(profileRow)]},{get_my_profile_sensitive_fields:success([{...privateRow,phone_verified_at:"invalid"}]),get_active_membership_tier:success("pro")}));
      expect((await result(tool,{})).structuredContent.error.code).toBe("backend_contract_error");
    }
  });
  it("rejects unauthenticated or missing identity before backend access",async()=>{
    const spy=vi.spyOn(admin,"supabaseForUser");
    for(const tool of [profile,summary,contact,notifications,markRead])expect((await result(tool,{}, {...ctx,getUserId:()=>null})).structuredContent.error.code).toBe("unauthenticated");
    expect(spy).not.toHaveBeenCalled();
  });
});
describe("Own notifications: complete vs bounded read-back",()=>{
  it("uses separate unread and recent owner-scoped queries, validates actual payload",async()=>{
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({notifications:[success([{...notice,read_at:"2026-11-24T13:00:00Z"}]),success([notice])]}));
    const r=await result(notifications);validate(notifications,r);
    expect(r.structuredContent.unread_count).toBe(1);expect(r.structuredContent.unread_count_complete).toBe(true);
    expect(r.structuredContent.groups.sessions.count).toBe(1);expect(r.structuredContent.recent).toHaveLength(1);
    expect(calls.filter(c=>c.table==="notifications"&&c.method==="eq")).toEqual(Array(2).fill({table:"notifications",method:"eq",args:["user_id",uid]}));
    expect(calls).toContainEqual({table:"notifications",method:"limit",args:[501]});
  });
  it("does not claim an exact total when bounded scan has more rows",async()=>{
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({notifications:[success([]),success(Array(501).fill(notice))]}));
    const r=await result(notifications);validate(notifications,r);
    expect(r.structuredContent.unread_count_complete).toBe(false);expect(r.structuredContent.unread_count).toBe(501);expect(r.structuredContent.next_action).toMatch(/At least/);
  });
  it("normalizes own-origin URLs and rejects executable or off-origin navigation",()=>{
    expect(safeNotificationLink("https://ilwirsports.app/orders?a=1#x","session")).toBe("/orders?a=1#x");
    for(const link of ["javascript:alert(1)","//evil.invalid","https://evil.invalid/x","/\\evil.invalid","https://ilwirsports.app.evil.invalid/","https://ilwirsports.app//evil.invalid"]){
      expect(safeNotificationLink(link,"session")).toBe("/sessions");
    }
  });
  it("does not emit unsafe raw notification link",async()=>{
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({notifications:[success([]),success([{...notice,link:"javascript:BAD"}])]}));
    const r=await result(notifications);validate(notifications,r);expect(JSON.stringify(r)).not.toContain("javascript:BAD");
  });
  it("marks explicit ids with owner filter and verifies read-back counts",async()=>{
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({notifications:[success([{id}]),success([])]}));
    const r=await result(markRead,{ids:[id,id.toUpperCase()]});validate(markRead,r);
    expect(r.structuredContent).toMatchObject({marked_read:1,selection_complete:true,unread_counts_complete:true,unread_counts:{total:0}});
    expect(calls).toContainEqual({table:"notifications",method:"in",args:["id",[id]]});
    expect(calls.filter(c=>c.table==="notifications"&&c.method==="eq")).toEqual(Array(2).fill({table:"notifications",method:"eq",args:["user_id",uid]}));
  });
  it("fails honestly on readback error after update rather than reporting zero unread",async()=>{
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({notifications:[success([{id}]),failure]}));
    const r=await result(markRead,{ids:[id]});expect(r.isError).toBe(true);
    expect(r.structuredContent.error.code).toBe("readback_unverified");expect(JSON.stringify(r)).not.toContain("PRIVATE_DATABASE_ERROR");
    expect(r.structuredContent.unread_counts).toBeUndefined();
  });
  it("rejects conflicting selection before backend access",async()=>{
    const spy=vi.spyOn(admin,"supabaseForUser");
    for(const input of [{},{ids:[]},{ids:[id],bucket:"all"}])expect((await result(markRead,input)).structuredContent.error.code).toBe("invalid_input");
    expect(spy).not.toHaveBeenCalled();
  });
  it("bounds selected writes to 200 and marks the selection incomplete",async()=>{
    const rows=Array.from({length:201},(_,i)=>({id:"84091a15-d2af-4db1-aa0c-"+i.toString(16).padStart(12,"0"),type:"session_reminder",created_at:notice.created_at}));
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({notifications:[success(rows),success(rows.slice(0,200).map(({id})=>({id}))),success(rows.slice(200).map(({id,type})=>({id,type})))]}));
    const r=await result(markRead,{bucket:"all"});validate(markRead,r);
    expect(r.structuredContent).toMatchObject({marked_read:200,selection_complete:false,unread_counts:{total:1}});
  });
  it("reports bounded bucket scan even if no matching row was selected",async()=>{
    const rows=Array.from({length:501},(_,i)=>({id:"84091a15-d2af-4db1-aa0c-"+i.toString(16).padStart(12,"0"),type:"session_reminder",created_at:notice.created_at}));
    vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({notifications:[success(rows),success([])]}));
    const r=await result(markRead,{bucket:"clubs"});validate(markRead,r);
    expect(r.structuredContent.selection_complete).toBe(false);expect(r.structuredContent.marked_read).toBe(0);expect(r.structuredContent.next_after).toBeTruthy();
    expect(calls.some(c=>c.method==="update")).toBe(false);
    const laterId=rows[500].id; vi.spyOn(admin,"supabaseForUser").mockReturnValue(makeClient({notifications:[success([{id:laterId,type:"club_join",created_at:notice.created_at}]),success([{id:laterId}]),success([])]}));
    const continued=await result(markRead,{bucket:"clubs",after:r.structuredContent.next_after});validate(markRead,continued);
    expect(continued.structuredContent).toMatchObject({marked_read:1,selection_complete:true,next_after:null});expect(calls).toContainEqual({table:"notifications",method:"or",args:["created_at.gt."+notice.created_at+",and(created_at.eq."+notice.created_at+",id.gt."+rows[499].id+")"]});
  });
});