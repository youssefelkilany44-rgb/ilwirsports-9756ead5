#!/usr/bin/env node
/**
 * S-Z03 / T244 — a read function must not redefine a product rule.
 *
 * Scans every `get_*` / `list_*` SQL function in `supabase/migrations`, takes its
 * LAST definition (later migrations `CREATE OR REPLACE`, so the last one is what
 * the database actually runs), and reports any predicate that excludes rows by
 * *category* rather than by *ownership*.
 *
 * The distinction matters:
 *   - `WHERE user_id = auth.uid()`      → ownership. Every caller sees their own
 *                                          rows; the number still means "all of it".
 *   - `AND reason IS DISTINCT FROM 'x'` → a product rule wearing a WHERE clause.
 *                                          The number no longer means "all of it".
 *
 * Only the second kind is reported. Each one must be named in a spec before it
 * may stay, which is what `READ_PATH_EXCLUSIONS` below records.
 *
 * Usage: node scripts/audit-read-path-exclusions.mjs [--json]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = "supabase/migrations";

/**
 * Every predicate that excludes rows, with a verdict. A verdict is one of:
 *
 *   product-rule  — the number means something other than "all the rows".
 *                   REQUIRES a spec reference. Without one this is a violation.
 *   publication   — rows not meant to be public are withheld (draft, archived,
 *                   hidden). A safety rule, but still recorded so nobody has to
 *                   rediscover it.
 *   authorization — the caller is not allowed to see these rows at all.
 *   guard         — input validation; malformed arguments cannot reach the query.
 *   parameter     — the caller chose the window explicitly; nothing is hidden.
 *
 * `spec: null` on a product-rule is a failure. The other verdicts are legitimate
 * without a spec, but each still has to say *why* here — that is the whole point
 * of the audit: the reason lives next to the predicate instead of in someone's head.
 */
export const READ_PATH_EXCLUSIONS = [
  {
    fn: "get_my_total_xp",
    predicate: "reason::text IS DISTINCT FROM 'flex_honours'",
    verdict: "product-rule",
    spec: "specs/004-ilwir-experience-expansion/tasks.md",
    anchor: "S-Z01 (OWNER DECISION 2026-09-05 — honours remain excluded from displayed XP)",
  },
  {
    fn: "get_venue_activity_counts",
    predicate: "status <> 'cancelled'",
    verdict: "product-rule",
    spec: "specs/022-launch-exit-control-and-growth/tasks.md",
    anchor: "T244 S-Z03 (recorded 2026-10-29 — a cancelled session is not venue activity)",
  },
  {
    fn: "list_public_flex_players",
    predicate: "s.status::text NOT IN ('draft','archived') AND s.is_hidden = false",
    verdict: "publication",
    reason: "A draft or archived session is not a public listing; a hidden one was withdrawn by its host.",
  },
  {
    fn: "list_public_flex_players",
    predicate: "l.status::text NOT IN ('draft','archived') AND l.is_hidden = false",
    verdict: "publication",
    reason: "Same rule one level up: a draft league cannot publish its players.",
  },
  {
    fn: "list_public_flex_rating_history",
    predicate: "s.status::text NOT IN ('draft','archived') AND s.is_hidden = false",
    verdict: "publication",
    reason: "Ratings from an unpublished session are not public record.",
  },
  {
    fn: "list_public_flex_rating_history",
    predicate: "l.status::text NOT IN ('draft','archived') AND l.is_hidden = false",
    verdict: "publication",
    reason: "Same rule one level up.",
  },
  {
    fn: "list_public_league_fixture_media",
    predicate: "s.status <> 'draft'::public.league_season_status",
    verdict: "publication",
    reason: "Media from an unopened season must not be publicly reachable.",
  },
  {
    fn: "list_public_league_fixture_media",
    predicate: "l.status <> 'draft'::public.league_status",
    verdict: "publication",
    reason: "Media from a draft league must not be publicly reachable.",
  },
  {
    fn: "get_nearby_venues_with_sessions",
    predicate: "p_lat::text NOT IN ('NaN','Infinity','-Infinity')",
    verdict: "guard",
    reason: "NaN/Infinity break the distance expression; the function returns empty instead of erroring.",
  },
  {
    fn: "get_nearby_venues_with_sessions",
    predicate: "p_lng::text NOT IN ('NaN','Infinity','-Infinity')",
    verdict: "guard",
    reason: "Same guard on longitude.",
  },
  {
    fn: "get_session_checkin_code",
    predicate: "IF NOT (v_sess.host_id = v_actor",
    verdict: "authorization",
    reason: "Only the host may read the check-in code. This is the ownership test, written as IF NOT.",
  },
  {
    fn: "get_top_card_referrers",
    predicate: "_window <> 'month'",
    verdict: "parameter",
    reason: "_window is an explicit argument: 'month' narrows the count, anything else means all-time. Nothing is hidden from the caller.",
  },
];

/** Predicates that scope rows to the caller. Not exclusions. */
const OWNERSHIP = /\b(user_id|owner_id|author_id|captain_user_id|member_id|profile_id|sender_id|recipient_id)\s*(=|IN)\s*\(?\s*(auth\.uid\(\)|SELECT auth\.uid\(\))/i;

/** Predicates that remove rows by category. */
const EXCLUSION_PATTERNS = [
  { name: "IS DISTINCT FROM", re: /\bIS\s+DISTINCT\s+FROM\b/i },
  { name: "NOT IN", re: /\bNOT\s+IN\s*\(/i },
  { name: "inequality", re: /(?<![<>!=])\s(<>\s*'|!=\s*')/ },
  { name: "negated equality", re: /\bNOT\s*\(\s*[a-z_.]+\s*=/i },
];

/** `status = 'cancelled'` style filters are category filters too, but positive. */
const POSITIVE_CATEGORY = /[a-z_.]+\s*(=|IN)\s*\(?\s*'[a-z_]+'/i;

function listMigrations(dir = MIGRATIONS) {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/**
 * Pulls every `CREATE [OR REPLACE] FUNCTION <name>` body out of one SQL file.
 * Bodies end at `$$;` / `$tag$;`, which is how every migration in this repo is written.
 */
function extractFunctions(sql) {
  const out = [];
  const head = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?([a-z0-9_]+)\s*\(/gi;
  let m;
  while ((m = head.exec(sql))) {
    const name = m[1];
    const rest = sql.slice(m.index);
    const tag = rest.match(/\$([a-z_]*)\$/i);
    if (!tag) continue;
    const open = rest.indexOf(tag[0]);
    const close = rest.indexOf(tag[0], open + tag[0].length);
    if (close === -1) continue;
    out.push({ name, body: rest.slice(open + tag[0].length, close) });
    head.lastIndex = m.index + close;
  }
  return out;
}

/** Latest definition wins — `CREATE OR REPLACE` means the last one is live. */
export function latestDefinitions(files = listMigrations()) {
  const latest = new Map();
  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS, file), "utf8");
    for (const fn of extractFunctions(sql)) {
      if (!/^(get|list)_/.test(fn.name)) continue;
      latest.set(fn.name, { ...fn, file });
    }
  }
  return latest;
}

/** Splits a body into its WHERE clauses so each predicate can be judged alone. */
function whereClauses(body) {
  const clauses = [];
  const re = /\bWHERE\b([\s\S]*?)(?=\bGROUP\s+BY\b|\bORDER\s+BY\b|\bLIMIT\b|\bRETURNING\b|\)\s*$|$)/gi;
  let m;
  while ((m = re.exec(body))) clauses.push(m[1]);
  return clauses;
}

/**
 * Classifies one function. Returns the exclusions it contains, each tagged with
 * whether a spec already names it.
 */
const norm = (s) => s.replace(/\s+/g, " ").replace(/^x\./, "").trim();

export function classify(name, body) {
  const found = [];
  for (const clause of whereClauses(body)) {
    for (const line of clause.split(/\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("--")) continue;
      if (OWNERSHIP.test(t)) continue;
      const isExclusion = EXCLUSION_PATTERNS.some((p) => p.re.test(t));
      if (!isExclusion) continue;
      found.push({ predicate: t.replace(/^AND\s+/i, "").replace(/[;,]$/, "").trim() });
    }
  }
  return found.map((f) => {
    const claim = READ_PATH_EXCLUSIONS.find(
      (e) => e.fn === name && norm(f.predicate).includes(norm(e.predicate)),
    );
    return { ...f, claim: claim ?? null, verdict: claim?.verdict ?? "UNCLAIMED" };
  });
}

/** Every read path, classified. */
export function audit() {
  const latest = latestDefinitions();
  const rows = [];
  for (const [name, def] of [...latest.entries()].sort()) {
    const exclusions = classify(name, def.body);
    rows.push({
      fn: name,
      file: def.file,
      excludes: exclusions.length > 0,
      exclusions,
      // A product rule with no spec is the only hard failure. Everything else
      // carries a written reason and is allowed to stay.
      violations: exclusions.filter((e) => e.verdict === "UNCLAIMED" || (e.verdict === "product-rule" && !e.claim.spec)),
      scopesToCaller: OWNERSHIP.test(def.body),
    });
  }
  return rows;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  const rows = audit();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(rows, null, 2));
  } else {
    const excl = rows.filter((r) => r.excludes);
    const violations = rows.flatMap((r) => r.violations.map((v) => ({ fn: r.fn, ...v })));
    const byVerdict = {};
    for (const r of excl) for (const e of r.exclusions) byVerdict[e.verdict] = (byVerdict[e.verdict] ?? 0) + 1;

    console.log(`scanned ${rows.length} get_*/list_* read functions`);
    console.log(`  ${rows.filter((r) => r.scopesToCaller).length} scope rows to the caller (not an exclusion)`);
    console.log(`  ${excl.length} carry a predicate that removes rows`);
    for (const [v, n] of Object.entries(byVerdict).sort()) console.log(`      ${v}: ${n}`);
    console.log("");
    for (const r of excl) {
      for (const e of r.exclusions) {
        const tail = e.claim?.anchor ? `  [${e.claim.anchor}]` : e.claim?.reason ? `  [${e.claim.reason}]` : "";
        console.log(`  ${r.fn}\n      ${e.predicate}\n      → ${e.verdict}${tail}`);
      }
    }
    if (violations.length) {
      console.log(`\nFAIL — ${violations.length} exclusion(s) no spec or reason covers:`);
      for (const v of violations) console.log(`  ${v.fn}: ${v.predicate}`);
      process.exitCode = 1;
    } else {
      console.log("\nOK — every read-path exclusion is either a named product rule or a recorded guard.");
    }
  }
}
