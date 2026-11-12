import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const source = readFileSync("src/lib/home.functions.ts", "utf8");

describe("Spec036 A91 Home MVP server-only award read", () => {
  it("uses the server service role because anon has no SELECT on private session_mvp_awards", () => {
    expect(source).toContain('cachedGlobalStat("mvps_total", () => countMvpPlayers(supabaseAdmin))');
    expect(source).not.toContain('cachedGlobalStat("mvps_total", () => countMvpPlayers(supabase))');
    expect(source).toContain('await import("@/integrations/supabase/client.server")');
  });
  it("publishes only the distinct aggregate MVP count, not private identity rows", () => {
    expect(source).toContain("return { count: new Set([...(awards.ids ?? []), ...(matches.ids ?? [])]).size, error: null };");
    expect(source).toContain("stats: { sessions: myJoinsCount, mvps: mvpCount,");
    expect(source).not.toContain("stats: { sessions: myJoinsCount, mvps: awards.ids");
  });
});