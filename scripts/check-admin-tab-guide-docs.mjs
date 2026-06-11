#!/usr/bin/env node
/**
 * Lint every <AdminTabGuide docsHref="..."> URL in src/routes/.
 *
 * Fails if any URL:
 *   - is malformed
 *   - returns >=400 to a HEAD (with GET fallback)
 *   - permanently redirects (3xx) to a different origin (likely stale link)
 *
 * Exits 0 when no docsHref attributes are present (the prop is optional).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = "src/routes";
const guideRe = /<AdminTabGuide\b[\s\S]*?\/>/g;
const docsRe = /docsHref\s*=\s*["'`]([^"'`]+)["'`]/;

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(f)) out.push(p);
  }
  return out;
}

const findings = [];
for (const file of walk(ROOT)) {
  const src = readFileSync(file, "utf8");
  for (const m of src.match(guideRe) ?? []) {
    const h = m.match(docsRe);
    if (h) findings.push({ file, url: h[1] });
  }
}

if (findings.length === 0) {
  console.log("[docsHref] no docsHref attributes found — nothing to lint");
  process.exit(0);
}

console.log(`[docsHref] checking ${findings.length} link(s)`);

const failures = [];
for (const { file, url } of findings) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    failures.push({ file, url, reason: "malformed URL" });
    continue;
  }
  try {
    let res = await fetch(url, { method: "HEAD", redirect: "manual" });
    // Some hosts disallow HEAD; retry with GET.
    if (res.status === 405 || res.status === 403) {
      res = await fetch(url, { method: "GET", redirect: "manual" });
    }
    const loc = res.headers.get("location");
    if (res.status >= 400) {
      failures.push({ file, url, reason: `HTTP ${res.status}` });
    } else if (res.status >= 300 && loc) {
      try {
        const target = new URL(loc, url);
        if (target.origin !== parsed.origin) {
          failures.push({
            file,
            url,
            reason: `cross-origin redirect → ${target.href}`,
          });
        }
      } catch {
        failures.push({ file, url, reason: `bad redirect Location: ${loc}` });
      }
    } else {
      console.log(`  ok  ${url}`);
    }
  } catch (e) {
    failures.push({ file, url, reason: `fetch error: ${e?.message ?? e}` });
  }
}

if (failures.length) {
  console.error("\n[docsHref] FAILED:");
  for (const f of failures) {
    console.error(`  ${f.file}\n    ${f.url}\n    → ${f.reason}`);
  }
  process.exit(1);
}
console.log("[docsHref] all links healthy");
