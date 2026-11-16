import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state=vi.hoisted(()=>({
  uid:"staff-a" as string | null,
  rows:[{ id:"t1", user_id:"customer-1", last_message_at:"2026-11-17T01:00:00Z", admin_unread_count:0, status:"open" }] as Array<{
    id:string;user_id:string;last_message_at:string;admin_unread_count:number;status:string;
  }>,
  profiles:[{id:"customer-1",display_name:"Member One",username:"member-one"}],
  onNotification:null as null | ((event:{new?:{type?:string}})=>void),
  reads:0,
  subscribed:0,
  removed:0,
}));
vi.mock("@/hooks/use-user-id",()=>({useUserId:()=>state.uid}));
vi.mock("@/integrations/supabase/safe-channel",()=>({
  safeSubscribe:()=>{state.subscribed++;},
  safeRemoveChannel:()=>{state.removed++;},
}));
vi.mock("@/integrations/supabase/client",()=>({
  supabase:{
    from:(table:string)=>({
      select:()=>({
        order:async()=>{state.reads++;return {data:[...state.rows],error:null};},
        in:async(_key:string,ids:string[])=>({
          data:state.profiles.filter(p=>ids.includes(p.id)),error:null,
        }),
      }),
    }),
    channel:()=>({
      on:(_event:string,options:{table:string;filter?:string},callback:(event:{new?:{type?:string}})=>void)=>{
        if(options.table==="notifications")state.onNotification=callback;
        return {subscribe:()=>{},unsubscribe:()=>{}};
      },
    }),
  },
}));
import { useAdminSupportThreads } from "@/hooks/useAdminSupportThreads";

beforeEach(()=>{
  state.uid="staff-a";
  state.rows=[{id:"t1",user_id:"customer-1",last_message_at:"2026-11-17T01:00:00Z",admin_unread_count:0,status:"open"}];
  state.onNotification=null;
  state.reads=0;
  state.subscribed=0;
  state.removed=0;
});
afterEach(()=>cleanup());

describe("R182 staff-owned support inbox live state",()=>{
  it("loads the real open thread and updates after a matching staff notification, not an unrelated one",async()=>{
    const {result,unmount}=renderHook(()=>useAdminSupportThreads(true));
    await waitFor(()=>expect(result.current.threads).toHaveLength(1));
    expect(result.current.threads[0].display_name).toBe("Member One");
    expect(state.subscribed).toBe(1);
    const initialReads=state.reads;
    await act(async()=>state.onNotification?.({new:{type:"other"}}));
    expect(state.reads).toBe(initialReads);
    state.rows.push({id:"t2",user_id:"customer-1",last_message_at:"2026-11-17T01:01:00Z",admin_unread_count:1,status:"open"});
    await act(async()=>state.onNotification?.({new:{type:"support_message"}}));
    await waitFor(()=>expect(result.current.threads).toHaveLength(2));
    unmount();
    expect(state.removed).toBe(1);
  });
  it("masks A's support threads synchronously when switching to B in the same browser",async()=>{
    const {result,rerender}=renderHook(()=>useAdminSupportThreads(true));
    await waitFor(()=>expect(result.current.threads).toHaveLength(1));
    state.uid="staff-b";
    state.rows=[];
    rerender();
    expect(result.current.threads).toEqual([]);
    await waitFor(()=>expect(result.current.loading).toBe(false));
    expect(result.current.threads).toEqual([]);
  });
});
