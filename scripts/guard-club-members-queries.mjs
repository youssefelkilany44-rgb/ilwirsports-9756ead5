/**
 * CI guard: every `.from("club_members")` query that is NOT followed by a
 * `club_id`-scoped filter within ~10 lines MUST include a `user_id` filter.
 * Catches accidental "select all memberships" queries that would let a
 * stat like Home → Clubs count rows for the whole platform instead of the
 * caller.
 *
 * Run: `node scripts/guard-club-members-queries.mjs`
 */
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

const files = execSync(
  `rg -l "from\\([\\"']club_members[\\"']\\)" src`,
  { encoding: "utf8" },
)
  .split("\n")
  .filter(Boolean);

const offenders = [];
for (const f of files) {
  const src = readFileSync(f, "utf8");
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!/\.from\(["']club_members["']\)/.test(lines[i])) continue;
    const window = lines.slice(i, Math.min(i + 12, lines.length)).join("\n");
    const hasUser = /\.eq\(["']user_id["']/.test(window) || /\.in\(["']user_id["']/.test(window);
    const hasClub = /\.eq\(["']club_id["']/.test(window) || /\.in\(["']club_id["']/.test(window);
    if (!hasUser && !hasClub) offenders.push(`${f}:${i + 1}`);
  }
}

if (offenders.length) {
  console.error("❌ club_members query without user_id or club_id filter:");
  for (const o of offenders) console.error("   " + o);
  process.exit(1);
}
console.log(`✅ ${files.length} files scanned, all club_members queries scoped.`);
