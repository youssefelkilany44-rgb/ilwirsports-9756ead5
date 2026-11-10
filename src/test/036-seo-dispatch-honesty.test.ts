import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SEO_CANONICAL_REPOSITORY, isCurrentSeoRepository, resolveRepo } from "@/lib/seo-dispatch";
import { parse } from "yaml";
const file = (name:string)=>readFileSync(resolve(process.cwd(),name),"utf8");
describe("Spec 036 A45: stale repo and GitHub 401 aren't green connectors",()=>{
 it("does not trust the old Lovable remix repo",()=>{
   expect(isCurrentSeoRepository("youssefelkilany44-rgb/ilwirsports-d9235bc6")).toBe(false);
   expect(isCurrentSeoRepository(SEO_CANONICAL_REPOSITORY)).toBe(true);
   expect(resolveRepo({GITHUB_REPO:"youssefelkilany44-rgb/ilwirsports-d9235bc6"} as NodeJS.ProcessEnv))
     .not.toEqual(SEO_CANONICAL_REPOSITORY);
 });
 it("current .github workflow has both manual trigger and safe daily scheduled SEO tests",()=>{
   const raw=file(".github/workflows/seo.yml");
   const doc=parse(raw);
   expect(doc.on.workflow_dispatch).toBeTruthy();
   expect(doc.on.schedule[0].cron).toBe("27 2 * * *");
   expect(raw).toContain("vitest run");
   expect(raw).not.toContain("publish-article");
 });
 it("server will not dispatch to stale configured repo or call protected job without auth",()=>{
   const api=file("src/routes/api/public/seo-dispatch.ts");
   expect(api).toContain("isCurrentSeoRepository(repo)");
   expect(api).toContain("githubAccessStatus: fileRes.status");
   expect(api).toContain("githubApiReadable: fileRes.ok");
   expect(api).toContain("stage: \"repository\"");
   expect(api).toContain("timingSafeEqualStr(provided");
   expect(api).toContain("verifyCsrf(request)");
 });
 it("operators see separate cron and token/repo misconfiguration, not fake green",()=>{
   const ui=file("src/routes/admin.seo-dispatch.tsx");
   expect(ui).toContain('ok={!!diag.githubApiReadable}');
   expect(ui).toContain('ok={!!diag.env?.repoCurrent}');
   expect(ui).toContain("GitHub rejected the configured credential (HTTP 401)");
   expect(ui).toContain("Manual diagnostic, not the autonomous publisher");
   expect(ui).toContain("SEO_DISPATCH_KEY is absent or invalid");
 });
});
