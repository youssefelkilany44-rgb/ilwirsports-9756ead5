/**
 * Least-privilege invariant — the guard that would have caught `restock_order_items`.
 *
 * WHY THIS EXISTS
 *
 * On 2026-09-14 a P1 was found in production: `public.restock_order_items(uuid)`
 * is SECURITY DEFINER (so it bypasses RLS) and was granted EXECUTE to
 * `authenticated`. Its body has no ownership check and no role check — only an
 * `ORDER_NOT_FOUND` raise and a `stock_restored` idempotency latch. Any logged-in
 * member could therefore POST /rest/v1/rpc/restock_order_items with an arbitrary
 * order id and inflate sellable stock. The application never needed the grant:
 * both call sites go through `supabaseAdmin` (service role).
 *
 * The repo already contained hand-written privilege assertions
 * (`public-catalogue-boundary.test.ts` checks `revoke all ... from anon,
 * authenticated`; `profiles-column-grants.test.ts` checks a revoked column).
 * Those guards are correct but BESPOKE: each one pins one object that somebody
 * already thought about. Nothing generalised, so the next over-granted function
 * sailed through a green suite of 6,815 tests.
 *
 * WHAT THIS DOES INSTEAD
 *
 * It replays every migration in filename order to compute the FINAL grant state
 * of every SECURITY DEFINER function, and then enforces a ratchet:
 *
 *   - a function newly reachable by `anon` or `authenticated` that is NOT in the
 *     reviewed baseline  -> FAIL (you must make a deliberate, reviewable decision)
 *   - a baseline entry whose exposure is gone -> FAIL (keep the inventory truthful)
 *
 * It is deliberately DETERMINISTIC. An earlier draft tried to infer "does this
 * function have an ownership check?" by pattern-matching the body, and produced
 * 27 false positives (`get_my_phone`, `get_my_profile_sensitive_fields` and
 * friends legitimately filter on `auth.uid()` in ways a regex cannot judge).
 * A guard that cries wolf gets switched off, so this one does not guess: it
 * compares against an explicit list and makes the human decide.
 *
 * The baseline is not a claim that all 94 entries are safe. It freezes the
 * status quo so no NEW exposure can ship unnoticed, and makes the existing debt
 * an explicit, reviewable inventory instead of an accident.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");
const BASELINE_PATH = join(process.cwd(), "src", "test", "privilege-exposure-baseline.json");

type Baseline = {
  functions: Record<string, { roles: string[]; reviewed: boolean }>;
};

const PRIVILEGED_ROLES = ["anon", "authenticated"] as const;

/**
 * Replay migrations in filename order (which is chronological by the project's
 * timestamp convention) and return every SECURITY DEFINER function that is
 * ultimately executable by `anon` or `authenticated`.
 */
function computeExposure(): Map<string, Set<string>> {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const definer = new Set<string>();
  const grants = new Map<string, Set<string>>();

  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");

    // `create [or replace] function [public.]name(args) ... security definer`
    const defRe =
      /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-z_0-9]+)\s*\([^)]*\)([\s\S]*?)(?=\$\$|\bas\b)/gi;
    let m: RegExpExecArray | null;
    while ((m = defRe.exec(sql))) {
      if (/security\s+definer/i.test(m[2])) definer.add(m[1].toLowerCase());
    }

    // `grant|revoke execute on function [public.]name(args) to|from role[, role]`
    const grantRe =
      /(grant|revoke)\s+(?:execute|all)[^;]*?on\s+function\s+(?:public\.)?([a-z_0-9]+)\s*\([^)]*\)\s*(?:from|to)\s+([^;]+);/gi;
    while ((m = grantRe.exec(sql))) {
      const verb = m[1].toLowerCase();
      const name = m[2].toLowerCase();
      const roles = grants.get(name) ?? new Set<string>();
      for (const role of m[3].split(",").map((r) => r.trim().toLowerCase())) {
        if (role === "public" || role === "anon" || role === "authenticated" || role === "service_role") {
          if (verb === "grant") roles.add(role);
          else roles.delete(role);
        }
      }
      grants.set(name, roles);
    }
  }

  const exposure = new Map<string, Set<string>>();
  for (const name of definer) {
    const roles = grants.get(name);
    if (!roles) continue;
    const reachable = new Set(PRIVILEGED_ROLES.filter((r) => roles.has(r)));
    if (reachable.size > 0) exposure.set(name, reachable);
  }
  return exposure;
}

const baseline: Baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
const exposure = computeExposure();

describe("least privilege — SECURITY DEFINER exposure to anon/authenticated", () => {
  it("has a readable baseline and a non-trivial exposure set", () => {
    // Negative control: if the migration replay silently broke (wrong path,
    // changed DDL wording), exposure would be empty and every later assertion
    // would pass vacuously. Fail loudly instead.
    expect(Object.keys(baseline.functions).length).toBeGreaterThan(50);
    expect(exposure.size).toBeGreaterThan(50);
  });

  it("introduces no NEW exposure that has not been explicitly reviewed", () => {
    const unreviewed = [...exposure.keys()].filter((name) => !(name in baseline.functions)).sort();

    expect(
      unreviewed,
      [
        "SECURITY DEFINER function(s) newly reachable by anon/authenticated.",
        "",
        "If the grant is genuinely required, add an entry to",
        "src/test/privilege-exposure-baseline.json and state WHY the role needs EXECUTE.",
        "If it is not required — the common case, because the app calls these through",
        "supabaseAdmin — revoke it instead:",
        "  revoke execute on function public.<name>(<args>) from authenticated;",
        "",
        `Offenders: ${unreviewed.join(", ") || "(none)"}`,
      ].join("\n"),
    ).toEqual([]);
  });

  it("keeps the baseline truthful — no stale entries for exposure that no longer exists", () => {
    const stale = Object.keys(baseline.functions)
      .filter((name) => !exposure.has(name))
      .sort();

    expect(
      stale,
      [
        "Baseline entries whose exposure has been removed.",
        "Delete them so the inventory reflects reality:",
        `Stale: ${stale.join(", ") || "(none)"}`,
      ].join("\n"),
    ).toEqual([]);
  });

  it("records the role set for each baseline entry without silent widening", () => {
    const widened: string[] = [];
    for (const [name, rec] of Object.entries(baseline.functions)) {
      const actual = [...(exposure.get(name) ?? [])].sort();
      const expected = [...rec.roles].sort();
      if (actual.join(",") !== expected.join(",")) {
        widened.push(`${name}: baseline=[${expected}] actual=[${actual}]`);
      }
    }
    expect(widened, `Role sets drifted:\n${widened.join("\n")}`).toEqual([]);
  });
});

describe("the two privilege controls stay linked", () => {
  const SQL_CONTROL = "tests/security/security-definer-grants.sql";

  it("the live-DB control names every function this suite revoked", () => {
    // `tests/security/security-definer-grants.sql` runs has_function_privilege()
    // against the real database — the strongest check available — but its
    // service-role list is HAND-MAINTAINED, so it only protects functions
    // somebody remembered to name. This assertion is the link: anything this
    // suite's migrations revoke must also be listed there, or the live check
    // silently stops covering it.
    const sql = readFileSync(join(process.cwd(), SQL_CONTROL), "utf8");
    for (const name of [
      "restock_order_items",
      "store_recent_aov_cents",
      "store_suggested_gwp_threshold_cents",
    ]) {
      expect(sql, `${name} must be listed in ${SQL_CONTROL}`).toContain(`'${name}'`);
    }
  });

  it("the live-DB control states its own limitation out loud", () => {
    // A hand-maintained allow-list that does not admit it is hand-maintained is
    // how a green run gets mistaken for "no over-granted function exists".
    const sql = readFileSync(join(process.cwd(), SQL_CONTROL), "utf8");
    expect(sql).toMatch(/KNOWN LIMITATION/i);
    expect(sql).toMatch(/HAND-MAINTAINED/i);
  });
});

describe("P1 regression — restock_order_items is not callable by authenticated", () => {
  const MIGRATION = "20260914040000_restock_rpc_least_privilege.sql";

  it("replayed exposure no longer includes restock_order_items", () => {
    expect(exposure.has("restock_order_items")).toBe(false);
  });

  it("the fix migration revokes authenticated and preserves service_role", () => {
    const sql = readFileSync(join(MIGRATIONS_DIR, MIGRATION), "utf8");
    expect(sql).toMatch(/revoke\s+execute\s+on\s+function\s+public\.restock_order_items\(uuid\)\s+from\s+authenticated/i);
    expect(sql).toMatch(/grant\s+execute\s+on\s+function\s+public\.restock_order_items\(uuid\)\s+to\s+service_role/i);
  });

  it("the fix is existence-guarded so it cannot fail in an environment predating the RPC", () => {
    const sql = readFileSync(join(MIGRATIONS_DIR, MIGRATION), "utf8");
    expect(sql).toContain("to_regprocedure('public.restock_order_items(uuid)')");
  });

  it("the fix touches no data — it is a REVOKE only", () => {
    const sql = readFileSync(join(MIGRATIONS_DIR, MIGRATION), "utf8");
    const withoutComments = sql.replace(/--[^\n]*/g, "");
    expect(withoutComments).not.toMatch(/\b(insert|update|delete|drop\s+table|truncate)\b/i);
  });

  it("both application call sites use the service-role client, not the user client", () => {
    const admin = readFileSync(join(process.cwd(), "src", "lib", "admin.functions.ts"), "utf8");
    const boundary = readFileSync(
      join(process.cwd(), "src", "lib", "restock-reconciliation.server.ts"),
      "utf8",
    );
    expect(admin.match(/restockOrderItemsOrThrow/g)?.length).toBe(3);
    expect(boundary).toContain('admin.rpc("restock_order_items"');
    expect(boundary).not.toContain("supabase.rpc");
  });
});
