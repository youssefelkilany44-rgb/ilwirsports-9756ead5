// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { countApprovedPublicSessionPhotos } from "@/lib/session-article/public-evidence.server";
import { buildSessionArticleFacts } from "@/lib/session-article/facts";
import { sessionArticleIndexable } from "@/lib/session-article/gates";

const SID = "246080c3-be24-47e6-81e2-5f83a8ca6875";
const ALBUM = "b422e44f-e9ba-4b24-aa29-5b6a10ef5d11";
const UPLOADER = "aaaee3fe-1122-4ee4-8899-d3d7bf9f1337";
const path = (name: string) => `${UPLOADER}/${ALBUM}/${name}`;
const worker = readFileSync("src/lib/session-article/automation.server.ts", "utf8");
const source = readFileSync("src/lib/session-article/facts.ts", "utf8");

type Item = {album_id: string; storage_path: string};
function fakeDb(opts: {
  albums?: unknown[]; albumCount?: number | null; albumError?: boolean;
  items?: unknown[]; itemCount?: number | null; itemError?: boolean; throwOnRead?: boolean;
} = {}) {
  const trace: Array<[string, string, unknown]> = [];
  const albumRows = opts.albums ?? [];
  const itemRows = opts.items ?? [];
  const albums = {
    select(_: string, args: unknown) { trace.push(["albums", "select", args]); return albums; },
    eq(field: string, value: unknown) { trace.push(["albums", field, value]); return albums; },
    is(field: string, value: unknown) { trace.push(["albums", field, value]); return albums; },
    async limit(n: number) {
      trace.push(["albums", "limit", n]);
      if(opts.throwOnRead) throw new Error("Gallery unavailable");
      return { data: albumRows, count: opts.albumCount === undefined ? albumRows.length : opts.albumCount,
        error: opts.albumError ? {code:"42501"} : null };
    },
  };
  const media = {
    select(_: string, args: unknown) { trace.push(["media", "select", args]); return media; },
    in(field: string, value: unknown) { trace.push(["media", field, value]); return media; },
    eq(field: string, value: unknown) { trace.push(["media", field, value]); return media; },
    async limit(n: number) {
      trace.push(["media", "limit", n]);
      return { data: itemRows, count: opts.itemCount === undefined ? itemRows.length : opts.itemCount,
        error: opts.itemError ? {code:"42501"} : null };
    },
  };
  const db = {from(table: string) {
    if(table === "gallery_albums")return albums;
    if(table === "gallery_items")return media;
    throw new Error("Private table accessed: " + table);
  }};
  return {db,trace};
}
const SESSION = {
  id: SID, slug:"run-it-back-5s-ok",title:"Run it back",sport:"Football",
  visibility:"public",status:"scheduled",is_ended:true,capacity:10,
  start_at:"2026-11-01T18:00:00+08:00",end_at:"2026-11-01T20:00:00+08:00",
};

describe("Spec036 R219 — grounded, consented session-story sources", () => {
  it("counts only valid non-video files in publicly visible galleries", async () => {
    const items: Item[] = [
      {album_id:ALBUM,storage_path:path("photo01.jpg")},
      {album_id:ALBUM,storage_path:path("photo02.webp")},
      {album_id:ALBUM,storage_path:"../../other.jpg"},
      {album_id:"1a7b6581-85c5-466e-aa16-044e628e99d6",storage_path:path("other.jpg")},
    ];
    const {db,trace}=fakeDb({albums:[{id:ALBUM}],items});
    expect(await countApprovedPublicSessionPhotos(db,SID)).toBe(2);
    expect(trace).toContainEqual(["albums","session_id",SID]);
    expect(trace).toContainEqual(["albums","is_public",true]);
    expect(trace).toContainEqual(["albums","visibility","public"]);
    for(const flag of ["deleted_at","hidden_at","archived_at"])
      expect(trace).toContainEqual(["albums",flag,null]);
    expect(trace).toContainEqual(["media","album_id",[ALBUM]]);
    expect(trace).toContainEqual(["media","is_video",false]);
    expect(trace).toContainEqual(["media","select",{count:"exact"}]);
    expect(JSON.stringify(trace)).not.toMatch(/uploader_id|caption|email/i);
  });
  it("fails closed for partial, malformed and unavailable sources", async () => {
    expect(await countApprovedPublicSessionPhotos(fakeDb().db,SID)).toBe(0);
    expect(await countApprovedPublicSessionPhotos(fakeDb({albums:[{id:ALBUM}]}).db,SID)).toBe(0);
    for(const bad of [
      {albumError:true},{throwOnRead:true},
      {albums:[{id:ALBUM}],albumCount:2},
      {albums:[{id:"not-an-id"}]},
      {albums:[{id:ALBUM}],itemError:true},
      {albums:[{id:ALBUM}],itemCount:null},
      {albums:[{id:ALBUM}],items:[{album_id:ALBUM,storage_path:path("valid.jpg")}],itemCount:2},
    ]) expect(await countApprovedPublicSessionPhotos(fakeDb(bad).db,SID)).toBeNull();
    expect(await countApprovedPublicSessionPhotos(fakeDb().db,"../../other")).toBeNull();
  });
  it("only counts publicly consented and QR-verified reviews in eligibility facts", () => {
    const reviews=[
      {stars:5,status:"visible",consent_public:true,reviewer_kind:"guest",verified_attendance:false,review_text:"private"},
      {stars:5,status:"visible",consent_public:true,reviewer_kind:"verified",verified_attendance:false},
      {stars:1,status:"visible",consent_public:false,reviewer_kind:"verified",verified_attendance:true},
      {stars:2,status:"pending",consent_public:true,reviewer_kind:"verified",verified_attendance:true},
      {stars:4,status:"visible",consent_public:true,reviewer_kind:"verified",verified_attendance:true},
    ];
    const facts=buildSessionArticleFacts(SESSION,{}, {verified_check_ins:1}, {},reviews,{});
    expect(facts.reviews.visibleConsentedCount).toBe(1);
    expect(facts.reviews.averageStars).toBe(4);
    expect(JSON.stringify(facts)).not.toContain("private");
    expect(sessionArticleIndexable({readinessScore:98,body_md:"Verified details"},facts,[]))
      .toEqual({index:false,reason:"insufficient_real_content"});
  });
  it("records real recap word count and validated photo count without exposing host copy",()=>{
    const note=Array.from({length:160},(_,i)=>"original host account "+i).join(" ");
    const facts=buildSessionArticleFacts(SESSION,{}, {verified_check_ins:1}, {},[],{host_write_up:note,photo_count:2});
    expect(facts.recap.hostWriteupWordCount).toBeGreaterThanOrEqual(150);
    expect(facts.recap.photoCount).toBe(2);
    expect(JSON.stringify(facts)).not.toContain("original host account");
  });
  it("maps real recap_text and tightens reviewer proof without rewriting manual articles",()=>{
    expect(worker).toContain("gender, recap_text");
    expect(worker).toContain("countApprovedPublicSessionPhotos(client");
    expect(worker).toContain("session.recap_text");
    expect(worker).toContain("publicPhotoCount > 0");
    for(const str of ['.eq("status", "visible")','.eq("consent_public", true)',
      '.eq("verified_attendance", true)', '.eq("reviewer_kind", "verified")',
      '.is("deleted_at", null)'])expect(worker).toContain(str);
    expect(worker).toContain('if (metadata.auto === false)');
    expect(worker).toContain('ai_status: "manual_locked"');
    expect(source).toContain('review.verified_attendance === true');
    expect(source).toContain('review.reviewer_kind === "verified"');
  });
});
