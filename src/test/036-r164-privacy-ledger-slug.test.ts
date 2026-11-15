import { describe, it, expect, vi } from "vitest";
import { publicPlayer, publicReviewProjection, safeGalleryPath } from "@/lib/session-review/public-projections";
import { readSignedPublicGallery } from "@/lib/session-review/public-gallery.server";
import { summarizeRecapXp, summarizePlayerXp, authoritativeMvpXp } from "@/lib/session-recap-activity.functions";
import { slugifyArticle } from "@/lib/article-draft-coercion";
import { isPreviousArticleSlug } from "@/lib/article-slug-alias";
import { readFileSync } from "node:fs";
const album = "f2878240-9d41-47da-a202-5e9384ace201";
const path = `c4e67932-ac7a-4510-a21e-050992e5aaa7/${album}/1794756298333-sszyxy.jpeg`;
function dbMock(visibility="public", albumRows=[{id:album}], media=[{id:"photo",album_id:album,storage_path:path,is_video:false,caption:"Match"}]) {
 const signed=vi.fn().mockResolvedValue({data:{signedUrl:"https://storage.example/signed"},error:null});
 const calls: unknown[][]=[];
 const db={storage:{from:vi.fn(()=>({createSignedUrl:signed}))},from:vi.fn((table:string)=>{
 const result={data:table==="sessions"?{visibility}:table==="gallery_albums"?albumRows:media,error:null};
 const q:any={then:(resolve:any)=>Promise.resolve(result).then(resolve)};
 for(const name of ["select","eq","is","in","order","limit"]){q[name]=(...args:unknown[])=>{calls.push([table,name,...args]);return q;};}
 q.maybeSingle=()=>Promise.resolve(result);return q;
 })};return {db,signed,calls};
}
describe("R164 public storage",()=>{
 it("signs the existing safe photo for 300 seconds, never uses a stored public URL",async()=>{
 const {db,signed,calls}=dbMock();const result=await readSignedPublicGallery(db,"session");
 expect(signed).toHaveBeenCalledWith(path,300);expect(result.photos[0]).toMatchObject({is_video:false,url:"https://storage.example/signed"});
 for(const column of ["hidden_at","deleted_at","archived_at"])expect(calls).toContainEqual(["gallery_albums","is",column,null]);
 expect(calls).toContainEqual(["gallery_albums","eq","is_public",true]);expect(calls).toContainEqual(["gallery_albums","eq","visibility","public"]);
 expect(calls).toContainEqual(["gallery_items","limit",12]);
 });
 it("does not sign media for private sessions",async()=>{const {db,signed}=dbMock("private");expect(await readSignedPublicGallery(db,"session")).toEqual({count:0,photos:[]});expect(signed).not.toHaveBeenCalled();});
 it("does not sign media without approved public albums",async()=>{const {db,signed}=dbMock("public",[]);await readSignedPublicGallery(db,"session");expect(signed).not.toHaveBeenCalled();});
 it("returns video truth without filtering it out",async()=>{const mock=dbMock("public",[{id:album}],[{id:"video",album_id:album,storage_path:path,is_video:true,caption:"Match"}]);expect((await readSignedPublicGallery(mock.db,"session")).photos[0].is_video).toBe(true);});
 it("rejects traversal and wrong album paths",()=>{expect(safeGalleryPath(path,album)).toBe(true);for(const bad of [path.replace(album,"other"),"https://other/file",`${path}/..`,path.replace("sszyxy","../private")])expect(safeGalleryPath(bad,album)).toBe(false);});
 it("surfaces signing errors with no dead fallback",async()=>{const {db,signed}=dbMock();signed.mockResolvedValue({data:null,error:{message:"denied"}} as any);await expect(readSignedPublicGallery(db,"session")).rejects.toThrow("public_gallery_signing_failed");});
});
describe("R164 review consent and identity",()=>{
 it("strips raw reviewer ID and anonymous private profile fields",()=>{const result=publicReviewProjection({reviewer_id:"private",stars:5},[{id:"private",is_public:false,display_name:"Secret",avatar_url:"https://secret"}]);expect(result).toEqual({stars:5,profile:null});});
 it("allows public name/avatar/tier only",()=>{expect(publicPlayer({id:"public",is_public:true,display_name:"Yusuf",avatar_url:"https://avatar",display_tier:"elite"})).toEqual({display_name:"Yusuf",avatar_url:"https://avatar",display_tier:"elite"});});
 it("own review read is authenticated and explicitly reviewer-scoped",()=>{const source=readFileSync("src/lib/session-reviews.functions.ts","utf8");const own=source.slice(source.indexOf("export const getOwnSessionReview"),source.indexOf("/** Safe public match-gallery"));expect(own).toContain('.middleware([requireSupabaseAuth])');expect(own).toContain('readOwnReviewScoped(supabaseAdmin, data.session_id, context.userId)');const helper=readFileSync("src/lib/session-review/own-review.server.ts","utf8");expect(helper).toContain('.eq("reviewer_id", userId)');expect(helper).toContain('.eq("session_id", sessionId)');expect(own).not.toContain('context.supabase.from("session_reviews")');expect(source.match(/\.eq\("status", "visible"\)/g)?.length).toBeGreaterThanOrEqual(3);expect(source.match(/\.eq\("consent_public", true\)/g)?.length).toBeGreaterThanOrEqual(3);});
});
describe("R164 XP truth",()=>{
 it("preserves 440 across 24 real input events, removing actor IDs from returned players",()=>{const rows=[{user_id:"host",reason:"session_hosted",ref_type:"session",amount:80},...Array.from({length:18},()=>({user_id:"private",reason:"session_joined",ref_type:"session",amount:20})),...Array.from({length:5},()=>({user_id:"private",reason:"mvp_award",ref_type:"mvp_vote",amount:0}))];expect(summarizeRecapXp(rows).totalXp).toBe(440);expect(summarizeRecapXp(rows).events.reduce((n,e)=>n+e.count,0)).toBe(24);const players=summarizePlayerXp(rows,[{id:"host",is_public:true,display_name:"Host"},{id:"private",is_public:false,display_name:"Secret"}]);expect(JSON.stringify(players)).not.toContain('"user_id"');expect(JSON.stringify(players)).not.toContain("Secret");expect(players.find(p=>p.profile===null)?.totalXp).toBe(360);});
 it("MVP sum uses both real authoritative award sources, not vote XP or invented 100",()=>{expect(authoritativeMvpXp([{reason:"mvp",ref_type:"match",amount:120},{reason:"mvp_award",ref_type:"mvp_win",amount:25},{reason:"mvp_award",ref_type:"mvp_vote",amount:5}])).toBe(145);expect(authoritativeMvpXp([])).toBe(0);});
});
describe("R164 article aliases",()=>{
 const target="sunday-fun-in-the-sun-15th-nov-11vs11-social-football-sabr-lions-shukr-warriors-football-11v11-at-the-campus-ampang";
 it("preserves the full target title slug under 160",()=>{expect(slugifyArticle(target.replaceAll("-"," "))).toBe(target);expect(slugifyArticle("word ".repeat(100)).length).toBeLessThanOrEqual(160);expect(slugifyArticle("word ".repeat(100))).not.toMatch(/-$/);});
 it("only resolves exact historical allowlisted safe slugs, never arbitrary destinations",()=>{expect(isPreviousArticleSlug({previous_slugs:["old-social-foo"]},"old-social-foo",target)).toBe(true);for(const old of ["https://evil.example","../private",target,"unlisted"])expect(isPreviousArticleSlug({previous_slugs:["old-social-foo"]},old,target)).toBe(false);});
});
