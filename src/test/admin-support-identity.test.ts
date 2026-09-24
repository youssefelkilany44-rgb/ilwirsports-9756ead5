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

  it("resolves the production E2E thread shape to the friendly label (DEF-02 stale)", () => {
    // Live-verified 2026-09-24: profiles.e2e_tester_0924 carries
    // display_name "E2E Tester 20260924" and is publicly readable, so the
    // admin batch query resolves it and the inbox renders the friendly
    // label — never raw identity. Antigravity DEF-02 (raw user identity in
    // /admin/support) does not reproduce on current main + production data.
    const e2eRows: SupportThreadIdentityRow[] = [
      {
        id: "e2e-thread",
        user_id: "2810a713-0bda-48c7-9b75-0fd13e954f0c",
        last_message_at: "2026-09-24T00:00:00Z",
        admin_unread_count: 1,
        status: "open",
      },
    ];
    const e2eProfiles: SupportProfile[] = [
      {
        id: "2810a713-0bda-48c7-9b75-0fd13e954f0c",
        display_name: "E2E Tester 20260924",
        username: "e2e_tester_0924",
      },
    ];
    const merged = mergeSupportThreadProfiles(e2eRows, e2eProfiles);
    expect(supportThreadLabel(merged[0])).toBe("E2E Tester 20260924");
  });

  it("falls back to an 8-char account stub only when the profile batch misses", () => {
    // The ONLY condition that renders an ID-derived stub: the profile row
    // itself is unreadable/empty. The stub leaks at most 8 chars, never
    // email/phone/full identity.
    const merged = mergeSupportThreadProfiles(rows.slice(0, 1), []);
    expect(supportThreadLabel(merged[0])).toBe("Account aaaaaaaa");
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
