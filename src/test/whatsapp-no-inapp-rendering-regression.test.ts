import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { execSync } from "node:child_process";

/**
 * Project-wide regression: no source file may render WhatsApp inside an
 * iframe / modal / app container. The ONLY references to whatsapp.com hosts
 * allowed in code are inside `src/lib/external-open.ts` (the canonical
 * external-launch helper) or test files that assert this contract.
 *
 * web.whatsapp.com and api.whatsapp.com both send `X-Frame-Options: DENY`
 * + restrictive CSP — they cannot be embedded and cause ERR_BLOCKED_BY_RESPONSE
 * inside the Lovable preview iframe / in-app webview.
 */
describe("project-wide WhatsApp embedding regression", () => {
  const root = process.cwd();

  const listTrackedSourceFiles = (): string[] => {
    const out = execSync("git ls-files src", { cwd: root, encoding: "utf8" });
    return out
      .split("\n")
      .filter(Boolean)
      .filter((p) => /\.(ts|tsx|js|jsx)$/.test(p));
  };

  const ALLOWED_REFERENCES = new Set<string>([
    // Canonical external-launch helper — owns the only whatsapp.com URLs.
    "src/lib/external-open.ts",
  ]);

  const FORBIDDEN_RENDER_PATTERNS: Array<{ name: string; re: RegExp }> = [
    { name: "<iframe src=… whatsapp", re: /<iframe[^>]*src\s*=\s*[^>]*whatsapp/i },
    { name: "iframe.src = whatsapp", re: /iframe[^=\n]*\.src\s*=\s*[^;]*whatsapp/i },
    { name: "router.push/navigate to whatsapp", re: /(?:router\.(?:push|navigate)|navigate)\s*\(\s*[^)]*whatsapp/i },
    { name: "Link to= whatsapp", re: /<Link[^>]*to\s*=\s*[^>]*whatsapp/i },
  ];

  it("no source file references api.whatsapp.com or web.whatsapp.com (except external-open.ts)", () => {
    const offenders: string[] = [];
    for (const rel of listTrackedSourceFiles()) {
      if (ALLOWED_REFERENCES.has(rel)) continue;
      if (rel.startsWith("src/test/")) continue; // tests assert the contract
      const src = readFileSync(join(root, rel), "utf8");
      const code = src.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
      if (/api\.whatsapp\.com/.test(code)) offenders.push(`${rel}: references api.whatsapp.com`);
      if (/web\.whatsapp\.com/.test(code)) offenders.push(`${rel}: references web.whatsapp.com`);
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("no source file embeds WhatsApp via iframe / router navigation / Link", () => {
    const offenders: string[] = [];
    for (const rel of listTrackedSourceFiles()) {
      if (rel.startsWith("src/test/")) continue;
      const src = readFileSync(join(root, rel), "utf8");
      const code = src.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const { name, re } of FORBIDDEN_RENDER_PATTERNS) {
        if (re.test(code)) offenders.push(`${relative(root, rel)}: ${name}`);
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});
