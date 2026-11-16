import { describe, expect, it } from "vitest";
import type { ChatRow } from "@/lib/chat-inbox-projection";
import { nextRecurringChats, tagRecurringSessionRows } from "@/lib/chat-inbox-recurrence";
import { readFileSync } from "node:fs";

const parent = "30c9cb07-23c9-4f59-bd32-a86fab4c4302";
const week1 = "abb1befa-56cc-45e1-8393-2f95e527784f";
const week2 = "693ea9ed-4590-43e4-9ce3-e56bd5490b94";
const week3 = "b0011af2-02f7-443f-a9d4-5f4a60e3b65a";
const session=(id:string,startAtMs:number,lifecycle:ChatRow["lifecycle"]="upcoming",title="RSX 9pm to 11 pm"):ChatRow=>({
  id:`session-${id}`,kind:"session",refId:id,title,preview:"You're hosting",isHost:true,
  lifecycle,startAtMs,
});
const WED=Date.parse("2026-11-18T13:00:00Z");
const rows=[session(parent,WED-7*86400000,"locked"),session(week1,WED),session(week2,WED+7*86400000),
  session(week3,WED+14*86400000),session("other",WED+7*86400000,"upcoming","RSX 9pm to 11 pm"),
  {id:"direct-1",kind:"direct" as const,refId:"1",title:"Muhammad",preview:"Salaam"},
  session("different",WED+10*86400000,"upcoming","RSX 9pm to 11 pm")];
const metadata=[
{id:parent,parent_session_id:null,recurrence_rule:"FREQ=WEEKLY"},
{id:week1,parent_session_id:parent,recurrence_rule:"FREQ=WEEKLY"},
{id:week2,parent_session_id:parent,recurrence_rule:"FREQ=WEEKLY"},
{id:week3,parent_session_id:parent,recurrence_rule:"FREQ=WEEKLY"},
{id:"other",parent_session_id:null,recurrence_rule:null},
{id:"different",parent_session_id:null,recurrence_rule:"FREQ=MONTHLY"},
];

describe("Spec036 R178 recurring session inbox: one relevant occurrence",()=>{
  it("tags only explicit parent/recurrence relations, never matching session names",()=>{
    const tagged=tagRecurringSessionRows(rows,metadata);
    expect(tagged.find(r=>r.refId===week1)?.recurrenceSeriesId).toBe(parent);
    expect(tagged.find(r=>r.refId===parent)?.recurrenceSeriesId).toBe(parent);
    expect(tagged.find(r=>r.refId==="other")?.recurrenceSeriesId).toBeUndefined();
    expect(tagged.find(r=>r.refId==="different")?.recurrenceSeriesId).toBe("different");
  });
  it("shows the next weekly occurrence, not the seven future fixtures, while retaining unrelated and direct chats",()=>{
    const tagged=tagRecurringSessionRows(rows,metadata);
    const live=nextRecurringChats(tagged.filter(r=>r.lifecycle!=="locked"));
    expect(live.filter(r=>r.recurrenceSeriesId===parent).map(r=>r.refId)).toEqual([week1]);
    expect(live.some(r=>r.refId==="other")).toBe(true);
    expect(live.some(r=>r.kind==="direct")).toBe(true);
    expect(live.some(r=>r.refId==="different")).toBe(true);
    expect(tagged.some(r=>r.refId===week3)).toBe(true); // data remains intact
  });
  it("exposes the next occurrence after the earlier one becomes archived",()=>{
    const tagged=tagRecurringSessionRows(rows,metadata);
    const nextRows=tagged.map(r=>r.refId===week1?{...r,lifecycle:"locked" as const}:r);
    const live=nextRecurringChats(nextRows.filter(r=>r.lifecycle!=="locked"));
    expect(live.filter(r=>r.recurrenceSeriesId===parent).map(r=>r.refId)).toEqual([week2]);
  });
  it("prefers a live fixture over future upcoming children",()=>{
    const tagged=tagRecurringSessionRows(rows,metadata);
    const active=tagged.map(r=>r.refId===week1?{...r,lifecycle:"active" as const}:r);
    expect(nextRecurringChats(active.filter(r=>r.lifecycle!=="locked")).filter(r=>r.recurrenceSeriesId===parent).map(r=>r.refId)).toEqual([week1]);
  });
  it("gracefully preserves all source rows when recurrence metadata is unavailable",()=>{
    expect(nextRecurringChats(tagRecurringSessionRows(rows,[]))).toHaveLength(rows.length);
  });
  it("uses caller-scoped session RLS and applies collapse only to live rows, leaving archive intact",()=>{
    const src=readFileSync("src/routes/_tabs.chats.tsx","utf8");
    expect(src).toContain('.select("id,parent_session_id,recurrence_rule").in("id", ids.slice(i, i + 100))');
    expect(src).toContain("return showArchived ? shelf : nextRecurringChats(shelf)");
    expect(src).toContain("if (error) return rows;");
    expect(src).not.toContain("service_role");
  });
});
