import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const lineup = read("src/components/lineup/SessionLineupBlock.tsx");
const functions = read("src/lib/lineup/lineup.functions.ts");
const server = read("src/lib/lineup/lineup.server.ts");
const authMigration = read("supabase/migrations/20261116195500_spec036_r173_remove_email_based_admin_bootstrap.sql");

describe("Spec036 R173 A174/A175 public lineup commitment + no-refresh behavior", () => {
  it("uses one public authoritative status reader for signed-in non-hosts", () => {
    expect(functions).toContain('loadSessionLineup(supabase, data.session_id, userId, supabaseAdmin)');
    expect(server).toContain('isPublicSession(session) && publicStatusClient');
    expect(server).toContain('tick: tickFor({');
  });
  it("keeps guest marker while hiding user and payment identifiers", () => {
    expect(lineup).toContain('tick: spot.tick');
    expect(lineup).toContain('userId: ""');
    expect(server).toContain('if (!isPublic) return { ...base, spots: null }');
  });
  it("reconciles while the session is visible without manual refresh", () => {
    expect(lineup).toContain('refetchInterval: 10_000');
    expect(lineup).toContain('refetchIntervalInBackground: false');
    expect(lineup).toContain('refetchOnWindowFocus: true');
    expect(lineup).toContain('createSafeChannel(');
    expect(lineup).toContain('"session_lineup_spots", "session_participants", "session_lineup_settings"');
  });
});

describe("Spec036 R173 legacy admin auto-grant removal", () => {
  it("drops the privileged email-equality trigger and function idempotently", () => {
    expect(authMigration).toContain("DROP TRIGGER IF EXISTS support_auto_grant_admin_trg ON auth.users;");
    expect(authMigration).toContain("DROP FUNCTION IF EXISTS public.support_auto_grant_admin();");
    expect(authMigration).not.toContain("INSERT INTO public.user_roles");
    expect(authMigration).not.toContain("DELETE FROM public.user_roles");
  });
});
