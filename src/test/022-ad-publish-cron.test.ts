import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/20261022096000_publish_cron_host.sql"),
  "utf8",
);
const t105Migration = migration.split("-- Spec 022 AD T105")[1] ?? "";

describe("Spec 022 AD T105 scheduled article cron host", () => {
  it("targets the canonical production hook without a Lovable preview host", () => {
    expect(t105Migration).toContain("https://ilwirsports.app/api/public/hooks/publish-scheduled");
    expect(migration).not.toMatch(/https?:\/\/[^\s'\"]+\.lovable\.app/i);
  });

  it("re-registers the named five-minute job after removing prior hook jobs", () => {
    expect(t105Migration).toMatch(
      /cron\.schedule\(\s*'ilwir-publish-scheduled-articles'\s*,\s*'\*\/5 \* \* \* \*'/i,
    );
    expect(t105Migration).toMatch(/cron\.unschedule/i);
    expect(t105Migration).toMatch(/jobname\s*=\s*'ilwir-publish-scheduled-articles'/i);
    expect(t105Migration).toMatch(/command\s+LIKE\s+'%hooks\/publish-scheduled%'/i);
  });

  it("reads the cron bearer from Vault rather than embedding a secret", () => {
    expect(t105Migration).toMatch(
      /'Authorization'\s*,\s*'Bearer '\s*\|\|\s*\(select decrypted_secret from vault\.decrypted_secrets where name\s*=\s*'cron_secret'\)/i,
    );
    expect(migration).not.toMatch(/'Authorization'\s*,\s*'Bearer\s+[A-Za-z0-9._-]{12,}'/i);
  });
});
