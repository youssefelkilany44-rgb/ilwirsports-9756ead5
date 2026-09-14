import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync("src/lib/sessions.functions.ts", "utf8");

describe("session post-commit notifications", () => {
  it("routes every session create_notification side effect through the failure-safe helper", () => {
    expect(source).toContain('from "@/lib/notify-best-effort"');
    expect(source).toContain('logTag: "joinSession.host"');
    expect(source).toContain('logTag: "requestSessionAccess.host"');
    expect(source).toContain('logTag: "decideAllPending.requester"');
    expect(source).toContain('logTag: "decideAccessRequest.requester"');
    expect(source).not.toContain('supabase.rpc("create_notification"');
  });
});
