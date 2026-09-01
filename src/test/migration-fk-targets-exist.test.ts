import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Guard: every `REFERENCES public.<table>` in a migration must name a table that
 * actually exists — either already live (present in the generated types) or
 * created by the migration set itself.
 *
 * This bug class has shipped twice and both times the owner hit it in the SQL
 * editor rather than CI:
 *   - 20260904030100 referenced xp_events columns that were never on the table
 *     (42703), and
 *   - 20260904030400/030600/030700 referenced `public.seasons`, which does not
 *     exist; the real table is `public.league_seasons` (42P01).
 * Both were invented identifiers that read plausibly and passed every other gate.
 */
describe("migrations: foreign-key targets resolve to real tables", () => {
  const migrationsDir = resolve(__dirname, "../../supabase/migrations");
  const typesPath = resolve(__dirname, "../integrations/supabase/types.ts");

  it("names no table that neither exists live nor is created by a migration", () => {
    const types = readFileSync(typesPath, "utf8");
    const liveTables = new Set([...types.matchAll(/^ {6}([a-z_]+): \{$/gm)].map((m) => m[1]));
    // Control: if the types file stops parsing, this guard is worthless — fail loudly.
    expect(liveTables.size).toBeGreaterThan(100);
    expect(liveTables.has("league_seasons")).toBe(true);

    const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql"));
    const created = new Set<string>();
    const referenced: { file: string; table: string }[] = [];

    for (const f of files) {
      const sql = readFileSync(resolve(migrationsDir, f), "utf8");
      for (const m of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?public\.([a-z_]+)/g)) {
        created.add(m[1]);
      }
      for (const m of sql.matchAll(/REFERENCES\s+public\.([a-z_]+)\s*\(/g)) {
        referenced.push({ file: f, table: m[1] });
      }
    }

    const unresolved = referenced.filter(
      (r) => !liveTables.has(r.table) && !created.has(r.table),
    );

    expect(
      unresolved,
      `Migrations reference tables that do not exist:\n` +
        unresolved.map((u) => `  ${u.file} -> public.${u.table}`).join("\n"),
    ).toHaveLength(0);
  });
});
