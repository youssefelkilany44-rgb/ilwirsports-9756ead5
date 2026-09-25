import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("support inbox notification deep link", () => {
  it("routes persisted /admin/support/:threadId links through the guarded inbox", () => {
    const detail = readFileSync("src/routes/admin.support_.$threadId.tsx", "utf8");
    const inbox = readFileSync("src/routes/admin.support.tsx", "utf8");
    const tree = readFileSync("src/routeTree.gen.ts", "utf8");
    expect(detail).toContain('createFileRoute("/admin/support_/$threadId")');
    expect(detail).toContain("<AdminSupportPage threadId={threadId} />");
    expect(inbox).toContain("threads.find((thread) => thread.id === threadId)");
    expect(inbox).toContain('to: "/admin/support/$threadId"');
    expect(tree).toContain("'/admin/support/$threadId': typeof AdminSupportThreadIdRoute");
    expect(tree).toMatch(
      /const AdminSupportThreadIdRoute = AdminSupportThreadIdRouteImport.update\(\{[\s\S]*?getParentRoute: \(\) => AdminRoute/,
    );
  });
});
