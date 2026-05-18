import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Regression guard: `record_player_share` runs as SECURITY DEFINER with a
 * pinned search_path, so `gen_random_bytes` MUST be schema-qualified as
 * `extensions.gen_random_bytes`. An unqualified call previously broke share
 * creation in production with `function gen_random_bytes(integer) does not exist`.
 *
 * This test parses every migration that (re)defines `record_player_share` and
 * asserts the LATEST definition uses the qualified call and contains no bare
 * `gen_random_bytes(` reference inside the function body.
 */
describe("record_player_share — gen_random_bytes is schema-qualified", () => {
  const migrationsDir = join(process.cwd(), "supabase/migrations");
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort(); // lexicographic == chronological (timestamp prefix)

  // Find all migrations that define record_player_share, keep the latest.
  const definitions = files
    .map((f) => ({ file: f, sql: readFileSync(join(migrationsDir, f), "utf8") }))
    .filter(({ sql }) =>
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.record_player_share\s*\(/i.test(sql),
    );

  it("has at least one migration defining record_player_share", () => {
    expect(definitions.length).toBeGreaterThan(0);
  });

  it("latest definition uses extensions.gen_random_bytes", () => {
    const latest = definitions[definitions.length - 1];
    // Extract just the function body for record_player_share (between CREATE and the trailing $function$).
    // Body is wrapped in a dollar-quoted block ($$ or $tag$); capture whichever was used.
    const match = latest.sql.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.record_player_share[\s\S]*?AS\s+(\$[a-zA-Z_]*\$)([\s\S]*?)\1/i,
    );
    expect(match, `Could not parse record_player_share body in ${latest.file}`).toBeTruthy();
    const body = match![1];

    expect(body).toMatch(/extensions\.gen_random_bytes\s*\(/);

    // No bare `gen_random_bytes(` — must always be schema-qualified.
    const bareCalls = body.match(/(?<!extensions\.)\bgen_random_bytes\s*\(/g) ?? [];
    expect(
      bareCalls,
      `Unqualified gen_random_bytes() call reappeared in ${latest.file} — must use extensions.gen_random_bytes()`,
    ).toHaveLength(0);
  });
});
