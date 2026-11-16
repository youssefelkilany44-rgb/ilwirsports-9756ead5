import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const source=readFileSync("src/routes/clubs_.$clubId.chat.tsx","utf8");
const root=readFileSync("src/routes/__root.tsx","utf8");
const server=readFileSync("src/lib/club-chat.functions.ts","utf8");
const metadata=readFileSync("src/lib/clubs.functions.ts","utf8");

describe("Spec036 R183 A190 club chat composer and member roles",()=>{
 it("hides the conflicting global bottom tab bar only on club room and chat private surfaces",()=>{
  expect(root).toContain('/^\\/clubs\\/[^/]+\\/(?:room|chat)$/.test(pathname)');
  expect(root).toContain('!hideBottomNav && <BottomNav />');
  expect(root).not.toContain('/^\\/clubs\\/[^/]+\\/room$/.test(pathname)');
 });
 it("one viewport scroller gives the composer a visible sibling above keyboard/safe area",()=>{
  expect(source).toContain('data-testid="club-chat-viewport"');
  expect(source).toContain('h-[100dvh] min-h-0 flex-col overflow-hidden');
  expect(source).toContain('min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain');
  expect(source).toContain('z-10 shrink-0 border-t');
  expect(source).toContain('<ChatMessageComposer');
  expect(source).toContain('env(safe-area-inset-bottom, 0px)');
 });
 it("club roles come from verified server-side membership roster and owner record",()=>{
  expect(metadata).toContain('"user_id, role, joined_at, profiles:profiles(display_name, avatar_url, display_tier)"');
  expect(source).toContain('clubDetail?.sections?.members === "ready"');
  expect(source).toContain('if (userId === ownerId) return "owner"');
  expect(source).toContain('members.find((member) => member.user_id === userId)?.role');
  expect(source).toContain('roleRank(a.role) - roleRank(b.role)');
  expect(source).toContain('roleLabel(senderRole)');
  expect(source).toContain('roleLabel(member.role)');
  expect(source).toContain('chatData?.status === "ok"');
 });
 it("member drawer is accessible with meaningful labels, no unauthorized roster writes",()=>{
  expect(source).toContain('aria-expanded={showMemberRoles}');
  expect(source).toContain('aria-controls="club-chat-members"');
  expect(source).toContain('aria-label="Club members and roles"');
  expect(source).toContain('aria-label="Close members list"');
  expect(source).toContain('className="grid h-11 w-11');
  expect(source).toContain('className="inline-flex min-h-11');
  expect(source).not.toContain('supabaseAdmin');
 });
 it("preserves all five chat states, security and moderation",()=>{
  for(const state of ["chat-loading","chat-failed","chat-restricted","chat-disabled","chat-empty","chat-feed","chat-message-composer"]){
    if(state==="chat-message-composer")expect(readFileSync("src/components/clubs/chat/ChatMessageComposer.tsx","utf8")).toContain(state);
    else expect(source).toContain(state);
  }
  expect(server).toContain('getClubChatMessages');
  expect(server).toContain('filterMessagesForViewer');
  expect(server).toContain('requireSupabaseAuth');
  expect(source).toContain('ChatModerationModal');
  expect(source).toContain('mutedUntil={chatData?.mutedUntil}');
 });
 it("never reuses an old member's club roster/chat cache after account changes",()=>{
  expect(source).toContain('const actorId = useUserId()');
  expect(source).toContain('queryKey: ["club-detail", clubId, actorId]');
  expect(source).toContain('queryKey: ["club-chat", clubId, actorId]');
  expect(source).toContain('return readForActor(actorId, () => getClubDetail');
  expect(source).toContain('return readForActor(actorId, () => getClubChatMessages');
  expect(source).toContain('enabled: !!actorId');
  expect(source).toContain('setShowMemberRoles(false)');
  expect(source).toContain('!actorId || isLoading');
  expect(source).not.toContain('queryKey: ["club-chat", clubId],');
 });
 it("empty state is a clear start action and touch messages expose moderation without requiring hover",()=>{
  expect(source).toContain("Write your first message below");
  expect(source).toContain("sm:group-focus-within:opacity-100");
  expect(source).toContain("opacity-100");
 });
});
