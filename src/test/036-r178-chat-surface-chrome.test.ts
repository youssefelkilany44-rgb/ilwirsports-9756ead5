import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isChatSurface } from "@/lib/chat-surface-routes";

const root=readFileSync("src/routes/__root.tsx","utf8");
const playbook=readFileSync("src/components/membership/PlaybookPill.tsx","utf8");

describe("Spec036 R178 fullscreen private chat chrome isolation",()=>{
  it.each([
    "/chats","/chats/admin-support","/dm/244d91a3-751f-4400-93ae-b8a6117e0449",
    "/sessions/abb1befa-56cc-45e1-8393-2f95e527784f/chat",
    "/sessions/abb1befa-56cc-45e1-8393-2f95e527784f/dm/member",
    "/clubs/test/chat","/clubs/test/room",
  ])("isolates %s",path=>expect(isChatSurface(path)).toBe(true));
  it.each(["/","/discover","/sessions/map","/sessions/123","/blog/article",
    "/clubs/sample","/membership/playbook","/profile","/about",
  ])("retains public navigation outside private transcript %s",path=>expect(isChatSurface(path)).toBe(false));
  it("keeps crawlable public SEO footer while excluding private chat viewport",()=>{
    expect(root).toContain('import { isChatSurface } from "@/lib/chat-surface-routes"');
    expect(root).toContain('!isChatSurface(pathname) && !isLesSurface && (isCommerceSurface ? <CommerceSupportFooter');
    expect(root).toContain('!isStoreSurface && !isCommerceSurface && !isAdminSurface && !isLesSurface && !isChatSurface(pathname) && <PlaybookPill />');
    expect(root).toContain('aria-label={t("footer.exploreNetwork")}');
    expect(playbook).toContain('isChatSurface(pathname)');
    const dm=readFileSync("src/routes/dm.$userId.tsx","utf8");
    expect(dm).toContain('min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain');
  });
});
