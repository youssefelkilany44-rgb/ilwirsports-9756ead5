import { afterEach, describe, expect, it } from "vitest";
import { usePlaybookStore } from "@/lib/playbook-store";
import { supportInboxSummary } from "@/lib/support-inbox-summary";
import { readFileSync } from "node:fs";

afterEach(()=>{
  usePlaybookStore.setState({
    userId:null,tier:null,membershipKey:null,done:{},dismissed:false,completed:false,
    hiddenUsers:{},completedUsers:{},
  });
  try { window.localStorage.removeItem("ilwir.playbook.v1"); } catch { /* no storage */ }
});

describe("Spec036 R178 support and playbook reminder UX",()=>{
 it("distinguishes an empty *unread* support queue from an empty inbox",()=>{
  expect(supportInboxSummary(16,0)).toBe("16 open conversations · All read");
  expect(supportInboxSummary(16,3)).toBe("3 unread conversations");
  expect(supportInboxSummary(0,0)).toBe("No open conversations");
  expect(supportInboxSummary(null,null)).toBe("Open staff support inbox");
 });
 it("admin support opens all unresolved threads rather than empty unread-only filter",()=>{
  const src=readFileSync("src/routes/_tabs.chats_.admin-support.tsx","utf8");
  expect(src).toContain('const [filter, setFilter] = useState<Filter>("open")');
 });
 it("user may hide reminders per-account locally without claiming the Playbook was completed",()=>{
  const store=usePlaybookStore;
  const uid="00000000-0000-4000-8000-000000000111";
  const other="00000000-0000-4000-8000-000000000112";
  store.getState().setUserId(uid);
  store.getState().start("pro","cycle-1");
  expect(store.getState().isHiddenForUser(uid)).toBe(false);
  store.getState().dismiss();
  expect(store.getState().isHiddenForUser(uid)).toBe(true);
  expect(store.getState().isCompletedForUser(uid)).toBe(false);
  expect(store.getState().completed).toBe(false);
  store.getState().syncWithMembership("pro","cycle-2",uid);
  expect(store.getState().isHiddenForUser(uid)).toBe(true);
  store.getState().setUserId(other);
  expect(store.getState().isHiddenForUser(other)).toBe(false);
 });
 it("keeps completedUsers untouched when merely hiding the floating pill",()=>{
  const id="00000000-0000-4000-8000-000000000113";
  usePlaybookStore.getState().setUserId(id);
  usePlaybookStore.getState().start("plus","membership1");
  usePlaybookStore.getState().dismiss();
  expect(Object.keys(usePlaybookStore.getState().completedUsers)).toEqual([]);
 });
});
