import { describe, it, expect } from "vitest";
import { readDuaResume, writeDuaResume } from "@/lib/dua-resume";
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
  it("retains index-only compatibility and tolerates unavailable storage",()=>{
    expect(readDuaResume("actor-a","all",3,null)).toEqual({category:"all",index:3,id:null});
    expect(readDuaResume("actor-a",null,-1,{getItem:()=>"{",setItem:()=>{throw Error("disabled");}})).toEqual({category:"all",index:0,id:null});
  });
});
