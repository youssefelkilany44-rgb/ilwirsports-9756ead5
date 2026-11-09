import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/admin.analytics.tsx","utf8");
const usersPanel = readFileSync("src/components/admin/UsersEngagementAnalytics.tsx","utf8");

describe("Spec036 N04/N05: independent User analytics tab remains accessible",()=>{
 it("keeps selected analytics tab state across onboarding loading/error/success",()=>{
   expect(source).toContain('const [analyticsTab, setAnalyticsTab] = useState<"onboarding" | "users">("onboarding")');
   const controlled=source.match(/<Tabs value={analyticsTab} onValueChange=/g)??[];
   expect(controlled).toHaveLength(2);
   expect(source).not.toContain('<Tabs defaultValue="onboarding">');
 });
 it("renders user engagement panel even if onboarding event read is unavailable",()=>{
   const fallback=source.split("if (err || !funnel) {")[1]?.split("const stepStart =")[0]??"";
   expect(fallback).toContain('role="alert"');
   expect(fallback).toContain("Onboarding analytics temporarily unavailable");
   expect(fallback).toContain("Loading onboarding events…");
   expect(fallback).toContain('<TabsContent value="users">');
   expect(fallback).toContain("<UsersEngagementAnalytics />");
   expect(fallback).toContain("Retry admin analytics");
 });
 it("provides its own distinct user analytics error, retry and no invented counts",()=>{
   expect(usersPanel).toContain('data-testid="admin-users-engagement-error"');
   expect(usersPanel).toContain("User engagement data could not be loaded");
   expect(usersPanel).toContain("no engagement counts are shown until the query succeeds");
   expect(usersPanel).toContain("q.refetch()");
 });
});
