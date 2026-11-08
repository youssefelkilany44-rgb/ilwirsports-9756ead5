import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { feedTitleMatchesStorefront } from "@/lib/store-feed-storefront";

const view=readFileSync(join(process.cwd(),"src/routes/admin.store.feed-diff.tsx"),"utf8");
const backend=readFileSync(join(process.cwd(),"src/lib/store-feed-diff.functions.ts"),"utf8");
describe("Spec 036 feed vs storefront title honesty",()=>{
 it("accepts variant package/size/color suffixes without flagging storefront mismatch",()=>{
   expect(feedTitleMatchesStorefront(
     "ILWIR Obsidian Energy · The Signal Jersey · XS · Black / Emerald / Gold",
     "ILWIR Obsidian Energy"
   )).toBe(true);
   expect(feedTitleMatchesStorefront("An unrelated product","ILWIR Obsidian Energy")).toBe(false);
 });
 it("UI uses the exact same name-comparison authority as backend, not raw equality",()=>{
   expect(backend).toContain("feedTitleMatchesStorefront(it.title, storefront.title)");
   expect(view).toContain("!feedTitleMatchesStorefront(r[k].title, r.storefront.title)");
   expect(view).not.toContain("r[k].title !== r.storefront.title");
 });
 it("retains price and visibility comparisons, not a generic everything-matches rule",()=>{
   expect(view).toContain("String(r[k].price) !== String(r.storefront.price)");
   expect(view).toContain('label="Availability"');
 });
});
