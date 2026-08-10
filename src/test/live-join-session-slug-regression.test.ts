import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20260810153000_live_join_and_session_slug.sql"),
  "utf8",
);
const joinOnlyMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20260810160000_join_session_repair_only.sql"),
  "utf8",
);
const genderColumnFix = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20260810203000_join_session_gender_column_fix.sql"),
  "utf8",
);
const sessionFunctions = readFileSync(
  resolve(process.cwd(), "src/lib/sessions.functions.ts"),
  "utf8",
);

describe("live session join repair", () => {
  it("does not require private phone data to join", () => {
    const joinBody = migration
      .split("CREATE OR REPLACE FUNCTION public.join_session")[1]
      .split("CREATE OR REPLACE FUNCTION public.ensure_session_slug_on_insert")[0];
    expect(joinBody).not.toMatch(/profile_phone|Add your number|SELECT gender, phone/i);
    expect(joinBody).toContain("_gender_restriction IN ('men','women')");
    expect(joinBody).toContain("COALESCE(_joins_locked, false)");
    expect(joinBody).toContain("_active < _cap");
  });

  it("ships the join repair independently and uses standard auth middleware", () => {
    expect(joinOnlyMigration).toContain("CREATE OR REPLACE FUNCTION public.join_session");
    expect(joinOnlyMigration).not.toMatch(/profile_phone|Add your number|SELECT gender, phone/i);
    expect(joinOnlyMigration).not.toContain("ensure_session_slug_on_insert");
    const joinServerFn = sessionFunctions
      .split("export const joinSession")[1]
      .split("export const leaveSession")[0];
    expect(joinServerFn).toContain(".middleware([requireSupabaseAuth])");
    expect(joinServerFn).not.toContain("getCallerSupabase");
  });

  it("reapplies the join RPC using the canonical sessions gender column", () => {
    expect(genderColumnFix).toContain("host_id, gender, joins_locked");
    expect(genderColumnFix).not.toContain("host_id, gender_restriction, joins_locked");
    expect(genderColumnFix).not.toMatch(/profile_phone|Add your number|SELECT gender, phone/i);
    expect(genderColumnFix).toContain("GRANT EXECUTE ON FUNCTION public.join_session(uuid)");
  });

  it("recovers schema drift without bypassing join business rules", () => {
    const joinServerFn = sessionFunctions
      .split("export const joinSession")[1]
      .split("export const leaveSession")[0];
    expect(joinServerFn).toContain("recoverableRpcFailure");
    expect(joinServerFn).toContain('["42703", "42883", "42501", "PGRST202"]');
    expect(joinServerFn).toContain("host_id, gender, joins_locked");
    expect(joinServerFn).not.toContain("host_id, gender_restriction, joins_locked");
    expect(joinServerFn).toContain('session.visibility === "public"');
    expect(joinServerFn).toContain('session.access === "private"');
    expect(joinServerFn).toContain("session.joins_locked");
    expect(joinServerFn).toContain("user_id: userId");
    expect(joinServerFn).not.toContain("user_id: data.userId");
  });
});

describe("canonical session links", () => {
  it("assigns the permanent slug inside every session insert", () => {
    expect(migration).toContain("BEFORE INSERT ON public.sessions");
    expect(migration).toContain("WHEN (NEW.slug IS NULL)");
    expect(migration).toContain("NEW.slug := _candidate");
    expect(migration).toContain("NEW.slug_updated_at := now()");
  });

  it("does not regenerate slugs on session edits", () => {
    expect(migration).not.toContain("BEFORE UPDATE ON public.sessions");
  });
});
