import { describe, it, expect } from "vitest";
import { readDuaResume, writeDuaResume, writePendingDuaResume, acknowledgeDuaResume } from "@/lib/dua-resume";
import { resolveDuaSelectionIndex } from "@/lib/dua-search";
const storage = () => { const values=new Map<string,string>(); return { getItem:(k:string)=>values.get(k)??null, setItem:(k:string,v:string)=>{ values.set(k,v); } }; };
describe("stable Deen resume identity",()=>{
  it("restores an ID after earlier bookmark removal or reordering",()=>{
    const prefs=storage();writeDuaResume("actor-a",{category:"saved",index:2,id:"three"},prefs);
    const resume=readDuaResume("actor-a","saved",2,prefs);
    expect(resume.id).toBe("three");expect(resolveDuaSelectionIndex([{id:"three"},{id:"two"}],resume.id,0)).toBe(0);
  });
  it("does not reuse another account or override a changed server position",()=>{
    const prefs=storage();writeDuaResume("actor-a",{category:"saved",index:2,id:"three"},prefs);
    expect(readDuaResume("actor-b","saved",2,prefs)).toEqual({category:"saved",index:2,id:null});
    expect(readDuaResume("actor-a","saved",1,prefs)).toEqual({category:"saved",index:1,id:null});
    expect(readDuaResume("actor-a","all",2,prefs)).toEqual({category:"all",index:2,id:null});
  });
  it("recovers the selected identity after reload before the debounced server save",()=>{
    const prefs=storage();writePendingDuaResume("actor-a",{category:"saved",index:2,id:"three"},"all",0,prefs);
    expect(readDuaResume("actor-a","all",0,prefs)).toEqual({category:"saved",index:2,id:"three"});
    expect(readDuaResume("actor-b","all",0,prefs)).toEqual({category:"all",index:0,id:null});
    expect(readDuaResume("actor-a","all",1,prefs)).toEqual({category:"all",index:1,id:null});
    acknowledgeDuaResume("actor-a","saved",2,prefs);
    expect(readDuaResume("actor-a","all",0,prefs)).toEqual({category:"all",index:0,id:null});
    expect(readDuaResume("actor-a","saved",2,prefs).id).toBe("three");
  });
  it("does not acknowledge a newer selection with an older mutation result",()=>{
    const prefs=storage();writePendingDuaResume("actor-a",{category:"saved",index:3,id:"four"},"all",0,prefs);
    acknowledgeDuaResume("actor-a","saved",2,prefs);
    // Server B completed while local C was still waiting to save; reload at B.
    expect(readDuaResume("actor-a","saved",2,prefs)).toEqual({category:"saved",index:3,id:"four"});
    expect(readDuaResume("actor-a","all",0,prefs).id).toBeNull();
    expect(readDuaResume("actor-a","saved",3,prefs).id).toBe("four");
    expect(readDuaResume("actor-a","all",0,prefs).id).toBeNull();
  });
  it("retains index-only compatibility and tolerates unavailable storage",()=>{
    expect(readDuaResume("actor-a","all",3,null)).toEqual({category:"all",index:3,id:null});
    expect(readDuaResume("actor-a",null,-1,{getItem:()=>"{",setItem:()=>{throw Error("disabled");}})).toEqual({category:"all",index:0,id:null});
  });
});
