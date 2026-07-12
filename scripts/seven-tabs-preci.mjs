#!/usr/bin/env node
/**
 * Pre-CI local gate: verify expected artifact paths exist, generate
 * trend.json (cached when inputs are unchanged), validate it against the
 * schema, and write a Markdown summary alongside the console output.
 *
 * Flags:
 *   --dry-run   Report what would fail without modifying any artifacts.
 *               (Skips staging + trend regeneration; only checks paths
 *               and validates an existing trend.json if present.)
 *   --strict    Fail on any validator warning, not just errors.
 *   --no-cache  Bypass the input-hash cache and regenerate trend.json.
 *
 * Env:
 *   SEVEN_TABS_ARTIFACT_DIR   default: test-results/seven-tabs
 *   SEVEN_TABS_TREND_DIR      default: .trend
 *   SEVEN_TABS_PRECI_SUMMARY  default: .trend/preci-summary.md
 *
 * Usage:
 *   node scripts/seven-tabs-preci.mjs [--dry-run] [--strict] [--no-cache]
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  copyFileSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const args = new Set(process.argv.slice(2));
const DRY = args.has("--dry-run");
const STRICT = args.has("--strict");
const NO_CACHE = args.has("--no-cache");

const ART_DIR = process.env.SEVEN_TABS_ARTIFACT_DIR || "test-results/seven-tabs";
const TREND_DIR = process.env.SEVEN_TABS_TREND_DIR || ".trend";
const RUN_ID = process.env.GITHUB_RUN_ID || `local-${Date.now()}`;
const TREND_OUT = join(TREND_DIR, "trend.json");
const CACHE_FILE = join(TREND_DIR, ".cache.json");
const SUMMARY_OUT = process.env.SEVEN_TABS_PRECI_SUMMARY || join(TREND_DIR, "preci-summary.md");

const REQUIRED = [
  join(ART_DIR, "backend-errors.json"),
  join(ART_DIR, "retry-stats.json"),
  "playwright-report",
];

const report = {
  steps: [],
  missing: [],
  regressions: 0,
  validation: "pending",
  cached: false,
  dryRun: DRY,
  strict: STRICT,
  cache: { status: "unknown", reason: "", inputHash: "", trendExists: false },
};
let exitCode = 0;

const step = (name, fn) => {
  process.stdout.write(`▶ ${name} ... `);
  try {
    const note = fn() || "";
    process.stdout.write(`ok${note ? ` (${note})` : ""}\n`);
    report.steps.push({ name, status: "ok", note });
  } catch (e) {
    process.stdout.write(DRY ? "WOULD FAIL\n" : "FAIL\n");
    console.error(`  ${e.message.split("\n").join("\n  ")}`);
    report.steps.push({ name, status: DRY ? "would-fail" : "fail", error: e.message });
    if (!DRY) exitCode = 1;
  }
};

const run = (cmd, argv) => {
  const r = spawnSync(cmd, argv, { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(" ")} exited with ${r.status}`);
};

const hashFiles = (files) => {
  const h = createHash("sha256");
  for (const f of files.sort()) {
    if (!existsSync(f)) {
      h.update(`${f}:missing\n`);
      continue;
    }
    const s = statSync(f);
    h.update(`${f}:${s.size}:${s.mtimeMs}\n`);
  }
  return h.digest("hex");
};

const writeSummary = () => {
  try {
    mkdirSync(TREND_DIR, { recursive: true });
    const lines = [
      `# Seven-tabs preflight summary`,
      ``,
      `- Mode: ${DRY ? "**dry-run**" : "live"}${STRICT ? " · **strict**" : ""}${report.cached ? " · cached" : ""}`,
      `- Generated: \`${new Date().toISOString()}\``,
      `- Validation: **${report.validation}**`,
      `- Regressions: **${report.regressions}**`,
      `- Cache: **${report.cache.status}** — ${report.cache.reason} (trend.json ${report.cache.trendExists ? "present" : "missing"}, hash \`${(report.cache.inputHash || "").slice(0, 12)}\`)`,
      ``,
      `## Steps`,
      ``,
      `| Step | Status | Note |`,
      `| ---- | ------ | ---- |`,
      ...report.steps.map(
        (s) =>
          `| ${s.name} | ${s.status} | ${(s.error || s.note || "").replace(/\n/g, " ").slice(0, 160)} |`,
      ),
    ];
    if (report.missing.length) {
      lines.push(``, `## Missing artifacts`, ``, ...report.missing.map((m) => `- \`${m}\``));
    }
    writeFileSync(SUMMARY_OUT, lines.join("\n") + "\n");
    console.log(`\n📝 Summary: ${SUMMARY_OUT}`);
  } catch (e) {
    console.error(`(could not write summary: ${e.message})`);
  }
};

process.on("exit", writeSummary);

// 1. Artifact paths
step("Verify required artifact paths exist", () => {
  const missing = REQUIRED.filter((p) => !existsSync(p));
  const hasTrace =
    existsSync("test-results") &&
    readdirSync("test-results", { recursive: true }).some(
      (f) =>
        typeof f === "string" &&
        (f.endsWith("trace.zip") || f.endsWith(".webm") || f.endsWith(".png")),
    );
  if (!hasTrace) missing.push("trace.zip|*.webm|*.png under test-results/");
  report.missing = missing;
  if (missing.length)
    throw new Error(`Missing (run \`npm run e2e:seven-tabs\` first):\n- ${missing.join("\n- ")}`);
});

// 2. Cache evaluation (always runs so dry-run reports hit/miss + reason).
const inputs = [join(ART_DIR, "retry-stats.json"), join(ART_DIR, "backend-errors.json")];
const inputHash = hashFiles(inputs);
let cache = {};
try {
  cache = JSON.parse(readFileSync(CACHE_FILE, "utf8"));
} catch {}
const trendExists = existsSync(TREND_OUT);
const cacheHit = !NO_CACHE && cache.inputHash === inputHash && trendExists;
const cacheReason = NO_CACHE
  ? "--no-cache flag"
  : !cache.inputHash
    ? "no prior cache entry"
    : cache.inputHash !== inputHash
      ? "input hash changed"
      : !trendExists
        ? "trend.json missing"
        : "inputs unchanged + trend.json present";
report.cache = { status: cacheHit ? "hit" : "miss", reason: cacheReason, inputHash, trendExists };
report.cached = cacheHit;

if (!DRY) {
  step("Stage retry-stats.json into trend dir", () => {
    if (cacheHit) return "cache hit, skipped";
    mkdirSync(join(TREND_DIR, RUN_ID), { recursive: true });
    copyFileSync(inputs[0], join(TREND_DIR, RUN_ID, "retry-stats.json"));
  });

  step("Generate trend.json", () => {
    if (cacheHit) return "cache hit, reused trend.json";
    run("node", ["scripts/seven-tabs-retry-trend.mjs", TREND_DIR, "--out", TREND_OUT]);
    mkdirSync(TREND_DIR, { recursive: true });
    writeFileSync(
      CACHE_FILE,
      JSON.stringify({ inputHash, generatedAt: new Date().toISOString() }, null, 2),
    );
  });
} else {
  step(
    "Evaluate trend.json cache (dry-run)",
    () => `${cacheHit ? "would skip regen" : "would regenerate"} — ${cacheReason}`,
  );
}

// 3. Validate (strict mode propagates via env to validator).
step("Validate trend.json against schema", () => {
  if (!existsSync(TREND_OUT)) {
    if (DRY) {
      report.validation = "skipped (no trend.json)";
      return "skipped";
    }
    throw new Error(`${TREND_OUT} missing`);
  }
  const r = spawnSync("node", ["scripts/validate-trend-json.mjs", TREND_OUT], {
    stdio: "inherit",
    env: { ...process.env, SEVEN_TABS_VALIDATE_STRICT: STRICT ? "1" : "" },
  });
  report.validation = r.status === 0 ? "ok" : "failed";
  if (r.status !== 0) throw new Error(`validator exited with ${r.status}`);
  try {
    const t = JSON.parse(readFileSync(TREND_OUT, "utf8"));
    report.regressions = (t.regressions || []).length;
  } catch {}
});

// 4. Local CI artifact check (skipped in dry-run, since it can mutate).
if (!DRY) {
  step("Run local CI artifact check", () => {
    run("node", ["scripts/seven-tabs-local-ci-check.mjs"]);
  });
}

if (exitCode === 0) {
  console.log(`\n✅ ${DRY ? "Dry-run" : "Pre-CI gate"} passed. trend.json: ${TREND_OUT}`);
} else {
  console.error(`\n❌ Pre-CI gate failed. See ${SUMMARY_OUT}`);
}
process.exitCode = exitCode;
