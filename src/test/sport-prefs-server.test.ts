import { beforeEach, describe, expect, it, vi } from "vitest";
const state=vi.hoisted(()=>({from:vi.fn(),upsert:vi.fn(),del:vi.fn(),eq:vi.fn(),maybe:vi.fn(),claims:vi.fn(),token:"Bearer test"}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
vi.mock("@tanstack/react-start",()=>({createServerFn:()=>{
  let validator:((data:unknown)=>unknown)|undefined;
  const chain:any={middleware:()=>chain,inputValidator:(fn:any)=>{validator=fn;return chain;},handler:(fn:any)=>(args:any={})=>fn({...args,data:validator?validator(args.data):args.data})};return chain;
}}));
vi.mock("@tanstack/react-start/server",()=>({getRequest:()=>({headers:{get:()=>state.token}})}));
vi.mock("@supabase/supabase-js",()=>({createClient:()=>({from:state.from,auth:{getClaims:state.claims}})}));
vi.mock("@/lib/sports-catalog.server",()=>({readPublicSportsCatalog:async()=>[]}));
import { getMySportPrefs, upsertMySportPrefs, resetMySportPrefs } from "@/lib/sport-prefs.functions";
const actor="00000000-0000-4000-8000-000000000001";
const ctx=()=>({userId:actor,supabase:{from:state.from}});
beforeEach(()=>{
  vi.clearAllMocks();state.token="Bearer test";
  state.upsert.mockResolvedValue({error:null});state.eq.mockResolvedValue({error:null});state.del.mockReturnValue({eq:state.eq});
  state.maybe.mockResolvedValue({data:null,error:null});state.claims.mockResolvedValue({data:{claims:{sub:actor}},error:null});
  state.from.mockImplementation((table:string)=>({upsert:state.upsert,delete:state.del,select:()=>({eq:()=>({maybeSingle:state.maybe}),order:async()=>({data:[],error:null})})}));
});
describe("preference mutation account intent",()=>{
  it("rejects stale/missing save intent before any database write",async()=>{
    for(const expected_user_id of [undefined,"other"]){
      await expect((upsertMySportPrefs as any)({context:ctx(),data:{expected_user_id}})).rejects.toThrow(/account changed/);
    }
    expect(state.from).not.toHaveBeenCalled();
  });
  it("writes only authenticated actor and strips the intent field from persisted preferences",async()=>{
    await (upsertMySportPrefs as any)({context:ctx(),data:{expected_user_id:actor,favorite_sport_ids:["sport"],preferred_distance_km:900}});
    expect(state.upsert).toHaveBeenCalledWith(expect.objectContaining({user_id:actor,favorite_sport_ids:["sport"],preferred_distance_km:100}),{onConflict:"user_id"});
    expect(state.upsert.mock.calls[0][0]).not.toHaveProperty("expected_user_id");
  });
  it("blocks an old reset/undo intent from mutating the current account",async()=>{
    await expect((resetMySportPrefs as any)({context:ctx(),data:{expected_user_id:"old-actor"}})).rejects.toThrow(/account changed/);
    expect(state.from).not.toHaveBeenCalled();
    await (resetMySportPrefs as any)({context:ctx(),data:{expected_user_id:actor}});
    expect(state.eq).toHaveBeenCalledWith("user_id",actor);
  });
  it("labels successful reads with server identity and does not disguise a denied read as no preferences",async()=>{
    expect(await (getMySportPrefs as any)()).toMatchObject({actorId:actor,prefs:null});
    state.maybe.mockResolvedValue({data:null,error:{code:"42501"}});
    const log=vi.spyOn(console,"error").mockImplementation(()=>{});
    try {await expect((getMySportPrefs as any)()).rejects.toThrow(/Couldn't load/);}finally{log.mockRestore();}
  });
  it("normalizes legacy unknown skill levels to the existing any contract",async()=>{
    for (const [stored, expected] of [["advanced", "advanced"], ["legacy-pro", "any"]]) {
      state.maybe.mockResolvedValue({data:{favorite_sport_ids:[],skill_level:stored,preferred_distance_km:15,preferred_time_bands:["evening"],barakah_mode:false},error:null});
      expect(await (getMySportPrefs as any)()).toMatchObject({actorId:actor,prefs:{skill_level:expected}});
    }
  });
});
