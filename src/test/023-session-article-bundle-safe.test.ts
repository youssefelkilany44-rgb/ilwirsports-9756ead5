import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Lovable publish failed 2026-10-26: `createSessionCore` (bundled for the browser too) dynamically
 * imports the session-article automation, so a Node built-in import there ("node:crypto") broke
 * `vite build` ("createHash is not exported by __vite-browser-external"). Keep these modules free
 * of Node built-ins.
 */
describe("session-article modules stay browser-bundle safe", () => {
  const dir = "src/lib/session-article";
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));

  it.each(files)("%s imports no Node built-in", (file) => {
    const src = readFileSync(`${dir}/${file}`, "utf8");
    expect(src).not.toMatch(/from\s+["']node:/);
    expect(src).not.toMatch(/from\s+["'](crypto|fs|path|os|child_process)["']/);
  });
});
