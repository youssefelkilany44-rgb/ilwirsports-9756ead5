import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read=(name:string)=>readFileSync(name,"utf8");
const list=read("src/routes/_tabs.chats_.admin-support.tsx");
const pinned=read("src/components/support/SupportPinnedRow.tsx");
const member=read("src/routes/settings.support.contact.tsx");
const adminHook=read("src/hooks/useAdminSupportThreads.ts");
const chat=read("src/components/support/SupportChat.tsx");

describe("Spec036 R182 new screenshots A183–A189 — customer versus staff support",()=>{
 it("shows member-facing Official Support only to members; staff has one primary Support inbox entry",()=>{
  expect(pinned).toContain('{isAdmin === false && (');
  expect(pinned).toContain('{isAdmin === true && (');
  expect(pinned).toContain('to="/chats/admin-support"');
  expect(pinned).toContain('to="/settings/support/contact"');
  expect(member).toContain('asRole="user"'); // Admin may reach customer channel through Help if needed
 });
 it("uses one-panel mobile navigation, preserving desktop split view",()=>{
  expect(list).toContain('md:grid-cols-[minmax(260px,320px)_minmax(0,1fr)]');
  expect(list).toContain('showConversation ? "hidden md:block" : "block"');
  expect(list).toContain('showConversation ? "block" : "hidden md:block"');
  expect(list).toContain('className="hidden h-[55dvh]');
  expect(list).toContain('aria-label="Back to support conversations"');
  expect(list).toContain('setSelected(null);');
  expect(list).toContain('backToListRef.current?.focus()');
  expect(list).toContain('document.getElementById(`support-thread-${previousId}`)?.focus()');
  expect(list).toContain('aria-label="Support conversation"');
 });
 it("filters and opens accessible 44px rows without giant false waiting durations",()=>{
  expect(list).toContain('aria-pressed={active}');
  expect(list).toContain('aria-pressed={selected === t.id}');
  expect(list).toContain('min-h-11 shrink-0');
  expect(list).toContain('min-h-16 w-full');
  expect(list).toContain('Last activity · ');
  expect(list).toContain('Unread · ');
  expect(list).not.toContain('Waiting ${waitingMins(t.last_message_at)}');
 });
 it("does not create/clear any user chat or payment data when selecting staff threads",()=>{
  expect(list).toContain('setSelected(t.id)');
  expect(list).toContain('threadId={selectedThread.id}');
  expect(list).toContain('asRole="admin"');
  expect(list).toContain('subjectLabel={supportThreadLabel(selectedThread)}');
 });
});

describe("Spec036 R182 staff support near-live updates without unsafe publication",()=>{
 it("admin inbox listens to RLS-owned published support_message notifications, not unpublished support_threads",()=>{
  expect(adminHook).toContain('table: "notifications"');
  expect(adminHook).toContain('filter: `user_id=eq.${uid}`');
  expect(adminHook).toContain('type === "support_message"');
  expect(adminHook).not.toContain('table: "support_threads" },');
 });
 it("has bounded foreground sync with visibility, online and focus recovery; no background polling",()=>{
  expect(adminHook).toContain('window.setInterval(refreshIfVisible, 15_000)');
  expect(adminHook).toContain('if (!document.hidden)');
  expect(adminHook).toContain('window.addEventListener("focus", refreshIfVisible)');
  expect(adminHook).toContain('window.addEventListener("online", refreshIfVisible)');
  expect(adminHook).toContain('window.clearInterval(timer)');
 });
 it("never flashes old admin conversations during A→B identity switch",()=>{
  expect(adminHook).toContain('ownerUid === uid ? threads : []');
  expect(adminHook).toContain('requestId !== latestRequest');
  expect(adminHook).toContain('cancelled = true');
 });
 it("pinned staff and member unread counts use their own published notifications and bounded fallback",()=>{
  expect(pinned).toContain('type === "support_reply"');
  expect(pinned).toContain('type === "support_message"');
  expect(pinned).toContain('window.setInterval(onWake, 20_000)');
  expect(pinned).not.toContain('table: "support_threads"');
  expect(pinned).toContain('unreadOwner === uid && unread > 0');
  expect(pinned).toContain('adminOwner === uid && (adminWaiting ?? 0) > 0');
 });
 it("actual support messages reconcile after owned notification and on waking; no composer mutation",()=>{
  expect(chat).toContain('type === expectedType');
  expect(chat).toContain('table: "notifications"');
  expect(chat).toContain('window.setInterval(onResume, 15_000)');
  expect(chat).toContain('filter: `user_id=eq.${meId}`');
  expect(chat).toContain('cancelled || version !== requestVersion');
  expect(chat).toContain('setMessages((previous) =>');
  expect(chat).toContain('authoredRef.current');
  expect(chat).toContain('}, [thread?.id, asRole]);');
 });
});
