import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  mergeSupportThreadProfiles,
  supportThreadLabel,
  type SupportProfile,
  type SupportThreadIdentityRow,
} from "@/lib/support-thread-identity";

const profiles: SupportProfile[] = [
  { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", display_name: "Amina Rahman", username: "amina" },
  { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", display_name: null, username: "ibn" },
  { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", display_name: "   ", username: "" },
];

const rows: SupportThreadIdentityRow[] = [
  {
    id: "t1",
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    last_message_at: "2026-09-24T00:00:00Z",
    admin_unread_count: 0,
    status: "open",
  },
  {
    id: "t2",
    user_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    last_message_at: "2026-09-24T00:00:00Z",
    admin_unread_count: 0,
    status: "open",
  },
  {
    id: "t3",
    user_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    last_message_at: "2026-09-24T00:00:00Z",
    admin_unread_count: 0,
    status: "open",
  },
];

describe("admin support identity", () => {
  it("prefers display name, then username, then a safe account fallback", () => {
    const merged = mergeSupportThreadProfiles(rows, profiles);
    expect(supportThreadLabel(merged[0])).toBe("Amina Rahman");
    expect(supportThreadLabel(merged[1])).toBe("@ibn");
    expect(supportThreadLabel(merged[2])).toBe("Account cccccccc");
  });

  it("does not expose profile fields beyond public support identity", () => {
    const src = readFileSync(join(process.cwd(), "src/hooks/useAdminSupportThreads.ts"), "utf8");
    expect(src).toContain('select("id,user_id,last_message_at,admin_unread_count,status")');
    expect(src).toContain('select("id,display_name,username")');
    expect(src).not.toMatch(/email|phone|full_name|metadata/);
  });

  it("keeps admin authorization in both inbox surfaces", () => {
    for (const path of [
      "src/routes/admin.support.tsx",
      "src/routes/_tabs.chats_.admin-support.tsx",
    ]) {
      const src = readFileSync(join(process.cwd(), path), "utf8");
      expect(src).toContain("useAdminSupportThreads");
      expect(src).toContain("isAdmin");
      expect(src).toContain("Admins only");
    }
  });
});
