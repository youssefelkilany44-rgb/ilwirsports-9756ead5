import { describe, expect, it, vi } from "vitest";
import { completeMomentumWithAuthority, generateMomentumWithAuthority, momentumWindow } from "@/lib/weekly-momentum-authority.server";

const actor="10000000-0000-4000-8000-000000000001",planId="10000000-0000-4000-8000-000000000002",fence="10000000-0000-4000-8000-000000000003";
const now=Date.parse("2026-11-30T23:59:59Z"),identity={actor,week:"2026-11-30",month:"2026-11"};
const plan=()=>({headline:"Test",summary:"Six missions",why:"Consistency",sport:[1,2,3].map(i=>({title:"Sport "+i,detail:"Fixture",xp:20,pillar:"Workrate"})),deen:[1,2,3].map(i=>({title:"Deen "+i,detail:"Fixture",xp:20,pillar:"Iman"}))});
const claim=()=>({...identity,state:"claimed",fence,expires_at:new Date(now+300000).toISOString()});
const stored=()=>({...identity,state:"stored",plan_id:planId,plan:plan(),source:"fallback"});
const ok=(data:unknown)=>({data,error:null});
const complete=()=>({...identity,state:"completed",plan_id:planId,category:"sport",title:"Sport 1",completion_id:fence,xp_awarded:20,milestone_unlocked:false,stored_plan:plan(),completed_before:0,completed_after:1,new_milestone_id:null});
const request={week:identity.week,planId,category:"sport" as const,title:"Sport 1"};

describe("DEEN-12 fenced authority client (held SQL candidate)",()=>{
  it("preserves UTC reward windows and fails closed on invalid actor/clock",async()=>{
    expect(momentumWindow(new Date(now+1000))).toEqual({week:"2026-11-30",month:"2026-12"});
    const call=vi.fn(),generate=vi.fn();
    expect(await generateMomentumWithAuthority(call,"bad",generate,()=>new Date(now))).toEqual({state:"held"});
    expect(await generateMomentumWithAuthority(call,actor,generate,()=>new Date(NaN))).toEqual({state:"held"});
    expect(call).not.toHaveBeenCalled();expect(generate).not.toHaveBeenCalled();
  });
  it("returns stored receipt without provider call",async()=>{
    const call=vi.fn().mockResolvedValue(ok(stored())),generate=vi.fn();
    expect(await generateMomentumWithAuthority(call,actor,generate,()=>new Date(now))).toMatchObject({state:"stored",planId});
    expect(call).toHaveBeenCalledOnce();expect(generate).not.toHaveBeenCalled();
  });
  it("rejects oversized leases and unknown plan fields",async()=>{
    const call=vi.fn().mockResolvedValue(ok({...claim(),expires_at:new Date(now+600000).toISOString()})),generate=vi.fn();
    expect(await generateMomentumWithAuthority(call,actor,generate,()=>new Date(now))).toEqual({state:"held"});
    expect(generate).not.toHaveBeenCalled();
    const invalid=plan();Object.assign(invalid.sport[0],{privateNote:"not part of contract"});
    call.mockClear();call.mockResolvedValue(ok(claim()));generate.mockResolvedValue({plan:invalid,source:"fallback"});
    expect(await generateMomentumWithAuthority(call,actor,generate,()=>new Date(now))).toEqual({state:"held"});
    expect(call).toHaveBeenCalledOnce();
  });
  it("does not persist a generation across a UTC month boundary",async()=>{
    let t=now;const call=vi.fn().mockResolvedValue(ok(claim()));
    const generate=vi.fn(async()=>{t+=2000;return{plan:plan(),source:"fallback"}});
    expect(await generateMomentumWithAuthority(call,actor,generate,()=>new Date(t))).toEqual({state:"held"});
    expect(call).toHaveBeenCalledOnce();
  });
  it("does not claim stale success when the persistence reply crosses a boundary",async()=>{
    let t=now;const call=vi.fn().mockResolvedValueOnce(ok(claim())).mockImplementationOnce(async()=>{t+=2000;return ok(stored())});
    expect(await generateMomentumWithAuthority(call,actor,async()=>({plan:plan(),source:"fallback"}),()=>new Date(t))).toEqual({state:"held"});
    expect(call).toHaveBeenCalledTimes(2);
  });
  it("completes with authority receipt only, not caller XP; refuses duplicate or stale replies",async()=>{
    const call=vi.fn().mockResolvedValue(ok(complete()));
    expect(await completeMomentumWithAuthority(call,actor,request,()=>new Date(now))).toMatchObject({state:"completed",xpAwarded:20});
    expect(call.mock.calls[0][0].p_payload).not.toHaveProperty("xp");
    call.mockResolvedValue(ok({...complete(),state:"already_done",xp_awarded:20}));
    expect(await completeMomentumWithAuthority(call,actor,request,()=>new Date(now))).toEqual({state:"held"});
    let t=now;call.mockImplementationOnce(async()=>{t+=2000;return ok(complete())});
    expect(await completeMomentumWithAuthority(call,actor,request,()=>new Date(t))).toEqual({state:"held"});
  });
});

describe("DEEN12 same-transaction reward bindings",()=>{
  it("holds wrong in-range reward, early milestone and contradictory counts",async()=>{
    for(const patch of [{xp_awarded:21},{xp_awarded:170,milestone_unlocked:true,new_milestone_id:fence},{completed_before:5,completed_after:6},{completed_before:2,completed_after:4},{stored_plan:undefined}]){
      const call=vi.fn().mockResolvedValue(ok({...complete(),...patch}));
      expect(await completeMomentumWithAuthority(call,actor,request,()=>new Date(now))).toEqual({state:"held"});
    }
  });
  it("accepts exact sixth receipt and refuses duplicate reward on replay",async()=>{
    const call=vi.fn().mockResolvedValue(ok({...complete(),xp_awarded:170,milestone_unlocked:true,completed_before:5,completed_after:6,new_milestone_id:planId}));
    expect(await completeMomentumWithAuthority(call,actor,request,()=>new Date(now))).toMatchObject({state:"completed",xpAwarded:170,milestoneUnlocked:true});
    call.mockResolvedValue(ok({...complete(),state:"already_done",xp_awarded:0,completed_before:6,completed_after:6}));
    expect(await completeMomentumWithAuthority(call,actor,request,()=>new Date(now))).toMatchObject({state:"already_done",xpAwarded:0,milestoneUnlocked:false});
    call.mockResolvedValue(ok({...complete(),state:"already_done",xp_awarded:0,completed_before:1,completed_after:2}));
    expect(await completeMomentumWithAuthority(call,actor,request,()=>new Date(now))).toEqual({state:"held"});
  });
});
