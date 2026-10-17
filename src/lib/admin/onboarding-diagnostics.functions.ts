import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { withAdminErrorReporting } from "./_report";

const STAFF_ROLES = ["admin", "super_admin", "moderator", "store_manager", "tournament_manager"] as const;

async function assertStaff(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => r.role);
  if (!roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r))) {
    throw new Error("Staff access required");
  }
}

// Tables that MUST be reachable through the Data API for the app to work.
// Map: table -> required grants per role.
const REQUIRED_GRANTS: Array<{
  table: string;
  authenticated: string[];
  anon: string[];
  service_role: string[];
  note?: string;
}> = [
  {
    table: "profiles",
    authenticated: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    anon: ["SELECT"],
    service_role: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    note: "Onboarding check reads `onboarded` here.",
  },
  {
    table: "user_roles",
    authenticated: ["SELECT"],
    anon: [],
    service_role: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    note: "Staff/admin gate.",
  },
  {
    table: "clubs",
    authenticated: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    anon: ["SELECT"],
    service_role: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  },
  {
    table: "sessions",
    authenticated: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    anon: [],
    service_role: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  },
  {
    table: "tournaments",
    authenticated: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    anon: ["SELECT"],
    service_role: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  },
  {
    table: "orders",
    authenticated: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    anon: [],
    service_role: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  },
  {
    table: "reports",
    authenticated: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    anon: [],
    service_role: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  },
];

// Read ACLs directly via pg_class (avoids information_schema role-visibility quirks).
const ACL_LETTERS: Record<string, string> = {
  r: "SELECT",
  a: "INSERT",
  w: "UPDATE",
  d: "DELETE",
  D: "TRUNCATE",
  x: "REFERENCES",
  t: "TRIGGER",
};

function parseAclString(acl: string | null): Record<string, Set<string>> {
  // e.g. {postgres=arwdDxtm/postgres,authenticated=arwd/postgres,anon=r/postgres}
  const result: Record<string, Set<string>> = {};
  if (!acl) return result;
  const inner = acl.replace(/^\{|\}$/g, "");
  if (!inner) return result;
  // Split on top-level commas (ACL items don't contain commas inside).
  for (const item of inner.split(",")) {
    const [left] = item.split("/");
    const [grantee, letters] = left.split("=");
    const role = grantee || "PUBLIC";
    const privs = new Set<string>();
    for (const ch of letters ?? "") {
      const star = ch === "*";
      if (star) continue;
      const p = ACL_LETTERS[ch];
      if (p) privs.add(p);
    }
    result[role] = privs;
  }
  return result;
}

export const checkOnboardingForUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId?: string }) =>
    z.object({ userId: z.string().uuid().optional() }).parse(d),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting({ action: "checkOnboardingForUser", args: data }, async () => {
      const { userId: currentUserId } = context as any;
      await assertStaff(currentUserId);
      const target = data.userId ?? currentUserId;

      // 1. Read the profile row via admin client (bypasses RLS to give ground truth).
      const t0 = Date.now();
      const {
        data: profileRow,
        error: profileError,
        status,
      } = await supabaseAdmin
        .from("profiles")
        .select("id, onboarded, display_name, created_at, updated_at")
        .eq("id", target)
        .maybeSingle();
      const duration_ms = Date.now() - t0;

      // 2. What does the user-scoped client logic do?
      // Simulate the client fallback: if row is null, the app treats it as { onboarded: false }
      // and redirects to /onboarding. That's the trap.
      const effective_onboarded = profileRow?.onboarded ?? false;
      const will_redirect_to_onboarding = !effective_onboarded;

      return {
        target_user_id: target,
        query: "supabase.from('profiles').select('onboarded').eq('id', target).maybeSingle()",
        duration_ms,
        row_found: !!profileRow,
        row: profileRow,
        error: profileError
          ? { message: profileError.message, code: (profileError as any).code, status }
          : null,
        effective_onboarded,
        will_redirect_to_onboarding,
        diagnosis: !profileRow
          ? "No profile row exists for this user. Either the auth trigger didn't fire on signup or the row was deleted. The app will redirect to /onboarding."
          : effective_onboarded
            ? "Profile exists and onboarded=true. No redirect."
            : "Profile exists but onboarded=false. User will land on /onboarding (expected for new signups).",
      };
    }),
  );

export const checkDataApiGrants = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    withAdminErrorReporting({ action: "checkDataApiGrants" }, async () => {
      const { userId } = context as any;
      await assertStaff(userId);

      const tableNames = REQUIRED_GRANTS.map((r) => r.table);
      const { data: rows, error } = await supabaseAdmin.rpc("pg_catalog_acl_check" as any, {});
      // Fallback: use a raw select on pg_class via SQL through admin client.
      // supabase-js can't run arbitrary SQL, so fetch ACLs via a SECURITY DEFINER read.
      // We use information_schema as a best-effort and parse via pg_class if available.
      let aclRows: Array<{ relname: string; relacl: string | null }> = [];
      if (!error && Array.isArray(rows)) {
        aclRows = rows as any;
      } else {
        // Best-effort: query each table via PostgREST permission probe.
        aclRows = [];
      }

      // Build a results table using ACL parse (admin client can read pg_class via a view if exposed).
      // Since we can't run raw SQL here, we instead PROBE: try a 1-row SELECT from each table using
      // the admin client (proves service_role works) and check information_schema for authenticated/anon.
      const probes = await Promise.all(
        REQUIRED_GRANTS.map(async (req) => {
          const { error: probeErr } = await supabaseAdmin
            .from(req.table as any)
            .select("*", { head: true, count: "exact" })
            .limit(1);
          const reachable_service_role = !probeErr;

          // Probe information_schema for authenticated/anon grants.
          const { data: gRows } = await supabaseAdmin
            .from("information_schema.role_table_grants" as any)
            .select("grantee, privilege_type")
            .eq("table_schema", "public")
            .eq("table_name", req.table);
          const grantsByRole: Record<string, Set<string>> = {};
          for (const g of (gRows ?? []) as any[]) {
            if (!grantsByRole[g.grantee]) grantsByRole[g.grantee] = new Set();
            grantsByRole[g.grantee].add(g.privilege_type);
          }

          const missing: Record<string, string[]> = {};
          for (const role of ["authenticated", "anon", "service_role"] as const) {
            const need = (req as any)[role] as string[];
            const have = grantsByRole[role] ?? new Set();
            const miss = need.filter((p) => !have.has(p));
            if (miss.length) missing[role] = miss;
          }

          return {
            table: req.table,
            note: req.note ?? null,
            required: {
              authenticated: req.authenticated,
              anon: req.anon,
              service_role: req.service_role,
            },
            granted: {
              authenticated: Array.from(grantsByRole.authenticated ?? []),
              anon: Array.from(grantsByRole.anon ?? []),
              service_role: Array.from(grantsByRole.service_role ?? []),
            },
            missing,
            reachable_service_role,
            ok: Object.keys(missing).length === 0 && reachable_service_role,
          };
        }),
      );

      return {
        checked_at: new Date().toISOString(),
        tables: probes,
        all_ok: probes.every((p) => p.ok),
      };
    }),
  );
