/**
 * Spec 024 T035 (US5, FR-031, FR-032, FR-034, FR-035): static guard for the league media RPC migration (M3).
 *
 * Behaviour is proven in league-media-rpc.pglite.test.ts. This file pins the shape a reviewer must not be
 * able to change silently: lock timeout, SECURITY DEFINER with a pinned search_path, REVOKE before GRANT,
 * the three-column public projection (never added_by), the staff gate, audit rows, no destructive DDL, and
 * parity between the SQL host allow-list and LEAGUE_MEDIA_HOST_ALLOWLIST in media-url.ts.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LEAGUE_MEDIA_HOST_ALLOWLIST } from "@/lib/leagues/media-url";

const MIGRATION = "supabase/migrations/20261026140200_league_fixture_media_rpcs.sql";
const PUBLIC_READ = "list_public_league_fixture_media";
const STAFF_ADD = "staff_add_league_fixture_media";
const STAFF_REMOVE = "staff_remove_league_fixture_media";
const STAFF_LIST = "list_league_fixture_media_staff";
const HOST_FN = "league_media_host_allowed";
const STAFF_FNS = [STAFF_ADD, STAFF_REMOVE, STAFF_LIST] as const;
const ALL_RPCS = [PUBLIC_READ, ...STAFF_FNS] as const;

function readMigration(): string {
  const path = resolve(process.cwd(), MIGRATION);
  expect(existsSync(path), `${MIGRATION} must exist`).toBe(true);
  return readFileSync(path, "utf8");
}

/** The text of one `CREATE OR REPLACE FUNCTION public.<name>(...)` block, through its closing dollar quote. */
function functionBlock(sql: string, name: string): string {
  const start = sql.search(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(`));
  expect(start, `function public.${name} must be defined`).toBeGreaterThan(-1);
  const bodyStart = sql.indexOf("AS $$", start);
  expect(bodyStart, `function public.${name} must have a $$ body`).toBeGreaterThan(-1);
  const end = sql.indexOf("$$;", bodyStart + 5);
  expect(end, `function public.${name} must close its $$ body`).toBeGreaterThan(bodyStart);
  return sql.slice(start, end + 3);
}

describe("M3 migration shape (T035)", () => {
  const sql = readMigration();

  it("sets lock_timeout to 8s before any DDL", () => {
    const lock = sql.indexOf("SET lock_timeout = '8s';");
    const firstDdl = sql.search(/\b(CREATE|ALTER|GRANT|REVOKE)\b/);
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(firstDdl);
  });

  it("is additive: no DROP, no TRUNCATE, no storage or bytea surface in executable SQL", () => {
    // Comments are stripped first: the header documents what is absent, and must not trip the scan.
    const code = sql.replace(/--.*$/gm, "");
    expect(code).not.toMatch(/\bDROP\s+(TABLE|FUNCTION|POLICY|COLUMN|INDEX)\b/i);
    expect(code).not.toMatch(/\bTRUNCATE\b/i);
    expect(code).not.toMatch(/storage\./i);
    expect(code).not.toMatch(/bytea/i);
  });

  it("defines every RPC and the host helper", () => {
    for (const name of [...ALL_RPCS, HOST_FN]) {
      expect(() => functionBlock(sql, name)).not.toThrow();
    }
  });

  it("every RPC is SECURITY DEFINER with a pinned search_path", () => {
    for (const name of ALL_RPCS) {
      const block = functionBlock(sql, name);
      expect(block, `${name} must be SECURITY DEFINER`).toMatch(/SECURITY DEFINER/);
      expect(block, `${name} must pin search_path`).toMatch(
        /SET search_path = pg_catalog, public/,
      );
    }
  });

  it("the host helper is IMMUTABLE and does not run as definer", () => {
    const block = functionBlock(sql, HOST_FN);
    expect(block).toMatch(/IMMUTABLE/);
    expect(block).not.toMatch(/SECURITY DEFINER/);
  });

  it("every RPC is revoked from PUBLIC, anon and authenticated before any grant", () => {
    for (const name of ALL_RPCS) {
      const revoke = sql.search(
        new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon, authenticated;`),
      );
      expect(revoke, `${name} must be revoked from PUBLIC, anon, authenticated`).toBeGreaterThan(-1);
      const grant = sql.search(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\(`));
      expect(grant, `${name} must have an explicit GRANT EXECUTE`).toBeGreaterThan(revoke);
    }
  });

  it("the public read is granted to anon and authenticated, and nothing else is granted to anon", () => {
    expect(sql).toMatch(
      new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${PUBLIC_READ}\\([^)]*\\) TO anon, authenticated;`),
    );
    for (const name of STAFF_FNS) {
      expect(sql).toMatch(
        new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO authenticated;`),
      );
      expect(sql).not.toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO [^;]*anon`));
    }
  });

  it("the public projection returns exactly kind, url and label, and never added_by", () => {
    const block = functionBlock(sql, PUBLIC_READ);
    expect(block).toMatch(/RETURNS TABLE\s*\(\s*kind text,\s*url text,\s*label text\s*\)/);
    expect(block).not.toMatch(/added_by/);
  });

  it("the public read shows only published rows on publicly visible seasons and leagues", () => {
    const block = functionBlock(sql, PUBLIC_READ);
    expect(block).toMatch(/is_published/);
    expect(block).toMatch(/s\.status\s*<>\s*'draft'/);
    expect(block).toMatch(/l\.review_status\s*=\s*'approved'/);
    expect(block).toMatch(/l\.status\s*<>\s*'draft'/);
  });

  it("the staff RPCs accept admin, tournament_manager or is_league_staff(league, 'media') only", () => {
    for (const name of STAFF_FNS) {
      const block = functionBlock(sql, name);
      expect(block, `${name} must check admin`).toMatch(/has_role\([^)]*'admin'/);
      expect(block, `${name} must check tournament_manager`).toMatch(/has_role\([^)]*'tournament_manager'/);
      expect(block, `${name} must check the media stage`).toMatch(/is_league_staff\([^)]*'media'\)/);
    }
  });

  it("the staff list does not expose added_by", () => {
    const block = functionBlock(sql, STAFF_LIST);
    expect(block).toMatch(/RETURNS TABLE\s*\(\s*id uuid,\s*kind text,\s*url text,\s*label text,\s*created_at timestamptz\s*\)/);
    expect(block).not.toMatch(/added_by/);
  });

  it("add and remove each write an audit row", () => {
    expect(functionBlock(sql, STAFF_ADD)).toMatch(/INSERT INTO public\.admin_audit_log/);
    expect(functionBlock(sql, STAFF_REMOVE)).toMatch(/INSERT INTO public\.admin_audit_log/);
  });

  it("validates https, the 2048 cap and refuses credentials in SQL, not only in TypeScript", () => {
    const block = functionBlock(sql, STAFF_ADD);
    expect(block).toMatch(/lower\(v_url\) LIKE 'https:\/\/%'/);
    expect(block).toMatch(/2048/);
    expect(block).toMatch(/LIKE '%@%'/);
  });

  it("the only DELETE on the media table sits in the remove RPC", () => {
    const deletes = sql.match(/DELETE FROM public\.league_fixture_media/g) ?? [];
    expect(deletes).toHaveLength(1);
    expect(functionBlock(sql, STAFF_REMOVE)).toMatch(/DELETE FROM public\.league_fixture_media/);
  });
});

describe("SQL host allow-list matches the TypeScript allow-list (T035 parity)", () => {
  it("league_media_host_allowed lists exactly LEAGUE_MEDIA_HOST_ALLOWLIST", () => {
    const block = functionBlock(readMigration(), HOST_FN);
    const array = block.match(/ARRAY\[([\s\S]*?)\]/);
    expect(array, "league_media_host_allowed must contain an ARRAY[...] allow-list").not.toBeNull();
    const sqlHosts = [...(array?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect(sqlHosts).toEqual([...LEAGUE_MEDIA_HOST_ALLOWLIST].sort());
  });
});
