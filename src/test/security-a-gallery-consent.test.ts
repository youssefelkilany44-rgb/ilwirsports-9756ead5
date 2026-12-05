import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const mig = readFileSync("supabase/migrations/20261205160000_security_a_gallery_probe_and_legal_rpc_v1.sql", "utf8");
const src = (p: string) => readFileSync(p, "utf8");

describe("security batch A", () => {
  it("gallery predicates only answer for the caller (or service_role)", () => {
    for (const fn of ["can_view_gallery_album", "can_view_gallery_item"]) {
      const body = mig.slice(mig.indexOf(`FUNCTION public.${fn}(`));
      expect(body.slice(0, 900)).toContain("auth.role() = 'service_role' OR _user_id IS NOT DISTINCT FROM auth.uid()");
    }
    expect(mig).toMatch(/GRANT EXECUTE ON FUNCTION public\.can_view_gallery_item\(uuid, uuid\) TO authenticated, service_role/);
  });
  it("legal acceptance columns are guarded by a trigger and written only by the RPC", () => {
    expect(mig).toContain("CREATE OR REPLACE FUNCTION public.record_legal_acceptance(");
    expect(mig).toContain("DROP TRIGGER IF EXISTS trg_guard_legal_acceptance_columns");
    expect(mig).toContain("legal_acceptance_requires_rpc");
    expect(mig).toMatch(/REVOKE ALL ON FUNCTION public\.record_legal_acceptance[^;]*FROM PUBLIC, anon/);
  });
  it("no client code writes the acceptance columns directly", () => {
    expect(src("src/lib/legal-acceptance.ts")).toContain('.rpc("record_legal_acceptance"');
    expect(src("src/lib/legal-acceptance.ts")).not.toMatch(/\.from\("profiles_private"\)\s*\.update/);
    const settings = src("src/components/settings/ConsentManagementSettings.tsx");
    expect(settings).toContain("recordLegalAcceptance(");
    expect(settings).not.toMatch(/\.update\(patch/);
  });
});
