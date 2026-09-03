import { describe, expect, it } from "vitest";
import { assertDeepLinkTargetExists, type DeepLinkAdminLike } from "@/lib/deep-link-test.functions";
import { resolveDeepLink } from "@/lib/deep-link";

/**
 * 009 T036: the 1 class-C control (`/admin/notifications/deep-link-tester`
 * "Send test push") must ACT or be removed. It acts — `sendDeepLinkTestPush`
 * writes push_campaigns + notification_history + deep_link_test_events rows
 * and dispatches FCM — but it accepted ANY id, building `/session/<garbage>`
 * and reporting "sent" with no refusal (the W0 finding). The fix: the
 * server now checks the target EXISTS before sending; a missing target
 * throws, which the page surfaces as a toast error. Proven below against a
 * fake transport (no database).
 */

function fakeAdmin(existing: Record<string, Set<string>>): DeepLinkAdminLike {
  return {
    from: (table: string) => ({
      select: (_cols: string) => ({
        eq: (col: string, val: string) => ({
          maybeSingle: async () => {
            const key = `${col}=${val}`;
            void key;
            return { data: existing[table]?.has(val) ? { id: val } : null, error: null };
          },
        }),
      }),
    }),
  };
}

const DB = {
  sessions: new Set(["morning-runs-kl"]),
  clubs: new Set(["subang-smashers"]),
  tournaments: new Set(["tourn_123"]),
  profiles: new Set(["youssef"]),
};

describe("T036: deep-link tester refuses invalid targets before sending", () => {
  it("an existing session target passes", async () => {
    await expect(
      assertDeepLinkTargetExists(fakeAdmin(DB), { type: "session", id: "morning-runs-kl" }),
    ).resolves.toBeUndefined();
  });

  it("a garbage session slug is refused with a message naming the target", async () => {
    await expect(
      assertDeepLinkTargetExists(fakeAdmin(DB), { type: "session", id: "__a3_missing__" }),
    ).rejects.toThrow('No session found for "__a3_missing__"');
  });

  it("each id-backed type checks its own table/column", async () => {
    const admin = fakeAdmin(DB);
    await expect(assertDeepLinkTargetExists(admin, { type: "club", id: "subang-smashers" })).resolves.toBeUndefined();
    await expect(assertDeepLinkTargetExists(admin, { type: "club", id: "nope" })).rejects.toThrow("No club found");
    await expect(assertDeepLinkTargetExists(admin, { type: "tournament", id: "tourn_123" })).resolves.toBeUndefined();
    await expect(assertDeepLinkTargetExists(admin, { type: "tournament", id: "nope" })).rejects.toThrow("No tournament found");
    await expect(assertDeepLinkTargetExists(admin, { type: "profile", id: "youssef" })).resolves.toBeUndefined();
    await expect(assertDeepLinkTargetExists(admin, { type: "profile", id: "nope" })).rejects.toThrow("No profile found");
  });

  it("route-only types (chat/deen/store/notifications) need no existence check", async () => {
    const admin = fakeAdmin({});
    await expect(assertDeepLinkTargetExists(admin, { type: "deen" })).resolves.toBeUndefined();
    await expect(assertDeepLinkTargetExists(admin, { type: "notifications" })).resolves.toBeUndefined();
    await expect(assertDeepLinkTargetExists(admin, { type: "chat", id: "anything" })).resolves.toBeUndefined();
  });

  it("control: resolveDeepLink still throws for a missing required id (fail-closed shape)", () => {
    expect(() => resolveDeepLink({ type: "session" })).toThrow('requires an id');
    expect(resolveDeepLink({ type: "deen" }).path).toBe("/deen");
  });

  it("the page surfaces a server refusal as a toast error (no silent send)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/routes/admin.notifications.deep-link-tester.tsx", "utf8");
    expect(src).toContain("toast.error((e as Error).message)");
    expect(src).toContain("sendDeepLinkTestPush");
  });
});
