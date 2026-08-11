import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/20260812014500_venue_activity_notification_runtime_repair.sql",
  ),
  "utf8",
);

describe("venue activity and notification runtime repair", () => {
  it("allows public aggregate venue reads without granting PUBLIC", () => {
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.get_venue_activity_counts\(uuid\[\], uuid\) FROM PUBLIC/i,
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.get_venue_activity_counts\(uuid\[\], uuid\)\s+TO anon, authenticated, service_role/i,
    );
  });

  it("uses only the private reminder timezone in the notification enqueue", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.enqueue_notification(");
    expect(sql).toContain("COALESCE(pp.reminder_timezone, 'UTC')");
    expect(sql).not.toContain("p.timezone");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public");
  });
});
