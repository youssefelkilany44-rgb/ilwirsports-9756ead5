/**
 * Guard: no authenticated-client `profiles` query may select a column that was
 * REVOKED by the production grant applied on 2026-12-21
 * (ILWIR-profiles-column-sql-077fca0e.sql). Selecting an ungranted column makes
 * Postgres reject the WHOLE query ("permission denied for table profiles"),
 * which silently breaks every feature on that code path (the AI-recommendations
 * `country` bug: 37 errors in 3 hours for real signed-in users).
 *
 * The grant: 21 public columns plus the four harmless reads restored after the
 * 21 Dec column check (phone_verified_at, journey_dismissed_at,
 * organizer_approved_at, verification_celebrated_at) = 25. Nothing personal
 * comes back: phone, the payout columns and the trial/arena ids stay revoked.
 *
 * Service-role clients (`supabaseAdmin`, `admin`, `.service`, and local aliases
 * of them) have ALL columns and are intentionally excluded.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const GRANTED = new Set([
  "id", "username", "display_name", "avatar_url", "bio", "bio_public", "city",
  "is_public", "is_verified", "verified_at", "display_tier", "can_organize",
  "onboarded", "onboarded_at", "jersey_size", "fit_pref", "created_at", "updated_at",
  "gender", "allow_ai_calls", "verified_trigger",
  // restored after the 21 Dec column check - timestamps and UI state only
  "phone_verified_at", "journey_dismissed_at", "organizer_approved_at",
  "verification_celebrated_at",
  "*", // handled below - only allowed on service-role lines, which we skip
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "test" || entry === "__tests__") continue;
    const p = join(dir, entry);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(p)) out.push(p);
  }
  return out;
}

// Matches: <client>.from("profiles").select(...) - supporting multiline literals.
const RE = /(\w+)\s*\.from\(["']profiles["']\)\s*\.select\(\s*["'\`]([\s\S]*?)["'\`]/g;

// Service-role clients, including local aliases such as `const db = supabaseAdmin as any`.
function serviceRoleAliases(src: string): Set<string> {
  const names = new Set<string>();
  for (const m of src.matchAll(/(?:const|let)\s+(\w+)\s*=\s*(?:supabaseAdmin|serviceClient|adminClient)\b/g)) {
    names.add(m[1]);
  }
  for (const m of src.matchAll(/import\s*\{[^}]*supabaseAdmin\s+as\s+(\w+)/g)) names.add(m[1]);
  return names;
}

describe("profiles column grants - authenticated selects stay within the grant", () => {
  it("no authenticated-client profiles.select reads a revoked column", () => {
    const root = join(process.cwd(), "src");
    const offenders: string[] = [];

    for (const file of walk(root)) {
      const src = readFileSync(file, "utf8");
      const aliases = serviceRoleAliases(src);
      for (const m of src.matchAll(RE)) {
        const client = m[1];
        // Skip service-role clients - they legitimately read every column.
        if (aliases.has(client) || /admin$/i.test(client) || /service/i.test(client)) continue;
        const rawCols = m[2].replace(/\s+/g, " ").trim();
        const cols = rawCols.split(",").map((c) => c.trim()).filter(Boolean);
        for (const col of cols) {
          const bare = col.replace(/\s+.*$/, "").replace(/:.*$/, ""); // drop aliases / count args / joins
          if (bare === "*") {
            offenders.push(`${file}: select("*") on the authed client leaks revoked columns`);
          } else if (!GRANTED.has(bare)) {
            offenders.push(`${file}: "${bare}" is not in the profiles SELECT grant`);
          }
        }
      }
    }

    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});
