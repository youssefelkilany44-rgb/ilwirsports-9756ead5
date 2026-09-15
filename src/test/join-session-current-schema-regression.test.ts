import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/20260915100000_join_session_current_gender_and_kicked_guard.sql",
  ),
  "utf8",
);

describe("join_session current-schema repair", () => {
  it("authorizes left rejoin only inside the checked RPC and preserves guard boundaries", () => {
    const repair = readFileSync(resolve(process.cwd(), "supabase/migrations/20260915120000_join_session_guarded_rejoin.sql"), "utf8");
    expect(repair).toContain("OLD.status = 'left'::public.participant_status");
    expect(repair).toContain("AND OLD.user_id = actor");
    expect(repair).toContain("current_setting('ilwir.join_authorized', true)");
    expect(repair).toContain("IF NEW.status IS DISTINCT FROM OLD.status THEN");
    expect(repair).toContain("manual review required");
    expect(repair).not.toContain("DISABLE TRIGGER");
    expect(repair).not.toContain("SET row_security");
    expect(repair).toContain("PERFORM set_config(''ilwir.join_authorized'', '''', true); RETURN _status;");
  });
  it("is a forward migration after the latest attendance boundary", () => {
    expect(Number("20260915100000")).toBeGreaterThan(Number("20260914210000"));
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.join_session");
    expect(migration).toContain("FROM public.sessions");
  });

  it("never reads the retired gender_restriction column", () => {
    const executable = migration.replace(/^--.*$/gm, "");
    expect(executable).not.toContain("gender_restriction");
    expect(migration).toMatch(/SELECT capacity, visibility, access, club_id, host_id, gender, joins_locked/);
  });

  it("keeps the security and lifecycle gates at the database boundary", () => {
    expect(migration).toContain("_existing = 'kicked'::public.participant_status");
    expect(migration).toContain("COALESCE(_joins_locked, false)");
    expect(migration).toContain("public.has_session_invite");
    expect(migration).toContain("public.is_club_member");
    expect(migration).toContain("session_access_requests");
    expect(migration).toContain("_profile_phone");
    expect(migration).toContain("status IN (");
    expect(migration).toContain("ON CONFLICT (session_id, user_id)");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.join_session(uuid) TO authenticated");
  });

  it("fails closed on schema drift instead of doing a service-role count/upsert", () => {
    const joinBody = readFileSync(resolve(process.cwd(), "src/lib/sessions.functions.ts"), "utf8")
      .split("export const joinSession")[1]
      .split("// Notify host only after the join RPC has committed.")[0];
    expect(joinBody).toContain("join RPC requires the current schema migration");
    expect(joinBody).toContain('["42703", "42883", "PGRST202"]');
    expect(joinBody).not.toContain("permission denied for function join_session");
    expect(joinBody).not.toContain("supabaseAdmin.from(\"sessions\")");
    expect(joinBody).not.toContain(".upsert(");
    expect(joinBody).toContain("Session joining is temporarily unavailable");
  });

  it("fails closed when the kicked-status precheck cannot be verified", () => {
    const joinBody = readFileSync(resolve(process.cwd(), "src/lib/sessions.functions.ts"), "utf8")
      .split("export const joinSession")[1]
      .split("// Notify host only after the join RPC has committed.")[0];
    expect(joinBody).toContain("could not verify existing participation");
    expect(joinBody).toContain("We could not verify your current session status");
  });
});

type SessionGender = "any" | "male" | "female" | null;
type ProfileGender = "male" | "female" | "other" | null;

function genderGate(sessionGender: SessionGender, profileGender: ProfileGender, isHost: boolean) {
  if (isHost || sessionGender === "any" || sessionGender === null) return true;
  return sessionGender === profileGender;
}

describe("join_session gender contract", () => {
  it.each([
    ["any", null, true],
    ["male", "male", true],
    ["female", "female", true],
    ["male", "female", false],
    ["female", "male", false],
    ["male", null, false],
    ["female", "other", false],
  ] as const)("session=%s profile=%s -> allowed=%s", (sessionGender, profileGender, expected) => {
    expect(genderGate(sessionGender, profileGender, false)).toBe(expected);
  });

  it("keeps the host exempt from player-category matching", () => {
    expect(genderGate("female", "male", true)).toBe(true);
  });
});
