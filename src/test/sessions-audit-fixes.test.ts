import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("sessions audit fixes (static contract)", () => {
  it("MCP leave uses the atomic RPC, never status 'cancelled'", () => {
    const s = read("src/lib/mcp/tools/leave-session-with-confirmation.ts");
    expect(s).toContain("release_session_participant_and_promote_waitlist");
    expect(s).toContain('p_action: "self_leave"');
    expect(s).not.toContain('status: "cancelled"');
  });
  it("promote_next_waitlist_player is service_role only and host-ops uses admin", () => {
    const m = read("supabase/migrations/20261206003500_promote_waitlist_service_role_only.sql");
    expect(m).toMatch(/REVOKE ALL ON FUNCTION public\.promote_next_waitlist_player\(uuid\) FROM PUBLIC, anon, authenticated/);
    const h = read("src/lib/host-ops.functions.ts");
    expect(h).toContain("promoAdmin as any).rpc(");
    expect(h).not.toMatch(/supabase\.rpc\(\s*"promote_next_waitlist_player"/);
  });
  it("session head marks cancelled sessions EventCancelled and noindex", () => {
    const r = read("src/routes/session.$slug.tsx");
    expect(r).toContain("EventCancelled");
    expect(r).toContain('(status === "open" || status === "scheduled") && isUpcoming');
    expect(read("src/lib/slug.functions.ts")).toContain("host_id, status");
  });
});
