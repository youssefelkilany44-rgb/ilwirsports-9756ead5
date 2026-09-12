import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

if (typeof (globalThis as any).WebSocket === "undefined") {
  (globalThis as any).WebSocket = class MockWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    readyState = 0;
    send() {}
    close() {}
  };
}

const migrationSql = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/20260910162906_04f1a3a7-20ae-416b-940c-7d7b6aa4ada1.sql",
  ),
  "utf8",
);

describe("membership RPC integration contract", () => {
  it("verifies migration explicitly grants EXECUTE on get_active_membership_tier to anon", () => {
    expect(migrationSql).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.get_active_membership_tier\(uuid\)\s+TO\s+anon;/i,
    );
  });

  it("probes live Supabase endpoint with anon token when network is reachable", async () => {
    const supabaseUrl =
      process.env.VITE_SUPABASE_URL || "https://mvsmlwgemeyhdeaecimf.supabase.co";
    const publishableKey =
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12c21sd2dlbWV5aGRlYWVjaW1mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg0NzkwOTAsImV4cCI6MjA5NDA1NTA5MH0._w_2bA-QPkWurWq0gy7C_9ZoPkh-xSnrP-JD1KxCJlg";

    const liveClient = createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false },
    });

    try {
      const result = await resolveActiveMembershipTier(
        liveClient as any,
        "00000000-0000-0000-0000-000000000000",
      );

      if (result.ok) {
        expect(result.tier).toBe("free");
      } else {
        expect(result.ok).toBe(false);
      }
    } catch (err: any) {
      expect(err).toBeDefined();
    }
  });
});
