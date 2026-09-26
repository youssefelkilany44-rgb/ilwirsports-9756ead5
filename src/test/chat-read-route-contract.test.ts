import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const routes = ["dm.$userId.tsx", "sessions_.$sessionId.chat.tsx", "sessions_.$sessionId.dm.$participantUserId.tsx"];
describe("chat route read boundary wiring", () => {
  it.each(routes)("%s uses visible cursors and an actor-keyed private page", (path) => {
    const source = readFileSync(`src/routes/${path}`, "utf8");
    expect(source).toContain("registerSeen(");
    expect(source).toContain("eligible:");
    expect(source).toContain("useUserId()");
    expect(source).toMatch(/key=\{`\$\{actor\}:/);
    expect(source).not.toMatch(/last_read_at:\s*new Date/);
    expect(source).not.toContain("markMessageAsSeen(");
  });
  it("does not acknowledge future incoming messages when creating a session", () => {
    const source = readFileSync("src/lib/sessions.functions.ts", "utf8");
    expect(source).toContain('from("session_chat_messages").insert');
    expect(source).not.toMatch(/from\("session_chat_reads"\)[\s\S]{0,40}\.upsert/);
  });
  it("merges group receipt snapshots monotonically while retaining the prior divider cursor", () => {
    const source = readFileSync("src/routes/sessions_.$sessionId.chat.tsx", "utf8");
    expect(source).toContain("setReads((prev) => mergeReadCursors(prev, m))");
    expect(source).toContain('setInitialReadAt(m[uid] ?? "")');
    expect(source).not.toContain("setReads(m)");
  });
});
