import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
const state = vi.hoisted(()=>({ actor:"actor-a" as string|null|undefined, fetch:vi.fn(), listeners:new Set<()=>void>() }));
vi.mock("@/hooks/use-user-id",()=>({useUserId:()=>state.actor}));
vi.mock("@/lib/require-auth-client",()=>({getClientUserId:()=>state.actor}));
vi.mock("@/lib/auth-boot",()=>({authBoot:{subscribe:(fn:()=>void)=>{state.listeners.add(fn);return()=>state.listeners.delete(fn);}}}));
vi.mock("@/lib/sport-prefs.functions",()=>({getMySportPrefs:()=>state.fetch()}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
import { useMySportPrefs } from "@/hooks/use-my-sport-prefs";
import { readSportPreferences, sportPrefsKey } from "@/lib/sport-prefs-scope";
let qc:QueryClient;
const response=(actorId=state.actor??null)=>({actorId,prefs:{favorite_sport_ids:[actorId!],skill_level:"any" as const,preferred_distance_km:10,preferred_time_bands:[],barakah_mode:false},sports:[]});
const wrapper=({children}:{children:ReactNode})=><QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const tick=()=>act(async()=>{await vi.advanceTimersByTimeAsync(1);});
beforeEach(()=>{vi.useFakeTimers();state.actor="actor-a";state.listeners.clear();state.fetch.mockReset().mockImplementation(async()=>response());qc=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity,placeholderData:(prev:unknown)=>prev}}});});
afterEach(()=>{cleanup();qc.clear();vi.useRealTimers();});
describe("personal sports preference scope",()=>{
  it("does not request preferences while identity is hydrating",async()=>{
    state.actor=undefined;
    const {result}=renderHook(()=>useMySportPrefs(),{wrapper});await tick();
    expect(result.current.data).toBeUndefined();
    expect(state.fetch).not.toHaveBeenCalled();
  });
  it("shares one actor query between home and sheet, never the public catalogue key",async()=>{
    const {result}=renderHook(()=>[useMySportPrefs(),useMySportPrefs()],{wrapper});await tick();
    expect(state.fetch).toHaveBeenCalledTimes(1);
    expect(result.current.map(x=>x.data?.actorId)).toEqual(["actor-a","actor-a"]);
    expect(qc.getQueryData(["sports-catalog"])).toBeUndefined();
  });
  it("drops A's placeholder immediately for B and for sign-out",async()=>{
    const {result,rerender}=renderHook(()=>useMySportPrefs(),{wrapper});await tick();
    state.fetch.mockImplementationOnce(()=>new Promise(()=>{}));
    state.actor="actor-b";state.listeners.forEach(fn=>fn());rerender();
    expect(result.current.data).toBeUndefined();await tick();
    expect(qc.getQueryData(sportPrefsKey("actor-a"))).toMatchObject({actorId:"actor-a"});
    state.actor=null;state.listeners.forEach(fn=>fn());rerender();expect(result.current.data).toBeUndefined();
  });
  it("rejects wrong server identity and an in-flight A-B-A response",async()=>{
    await expect(readSportPreferences("actor-a",async()=>response("actor-b"))).rejects.toThrow(/account changed/);
    await expect(readSportPreferences("actor-a",async()=>{
      state.actor="actor-b";state.listeners.forEach(fn=>fn());state.actor="actor-a";state.listeners.forEach(fn=>fn());
      return response("actor-a");
    })).rejects.toThrow(/Account changed/);
    expect(state.listeners.size).toBe(0);
  });
  it("retains known same-actor preferences on error instead of successful empty defaults",async()=>{
    const {result}=renderHook(()=>({...useMySportPrefs()}),{wrapper});await tick();
    state.fetch.mockRejectedValue(new Error("offline"));
    await act(async()=>{await result.current.refetch();});await tick();
    expect(result.current.isError).toBe(true);
    expect(result.current.data?.prefs?.favorite_sport_ids).toEqual(["actor-a"]);
  });
});
