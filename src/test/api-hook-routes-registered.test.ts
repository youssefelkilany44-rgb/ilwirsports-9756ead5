/**
 * Every file under src/routes/api/public/hooks/ must register a route whose path
 * matches its filename.
 *
 * season-close-scheduler.ts exported handleSeasonCloseScheduler() and nothing
 * else. It type-checked, it had unit tests over the handler, and every gate was
 * green — but no createFileRoute call mounted it, so the deployed URL answered
 * 404 to GET and POST alike. The scheduled pg_cron job would have posted into a
 * 404 nightly, which the caller cannot distinguish from a rejected bearer.
 *
 * Testing the handler function proves nothing about whether the URL exists. This
 * asserts the mounting, and that the mounted path matches the file's location so
 * a copy-pasted registration cannot silently shadow a sibling.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const HOOK_DIR = "src/routes/api/public/hooks";
const files = readdirSync(HOOK_DIR).filter((f) => /\.tsx?$/.test(f));

describe("api/public/hooks route registration", () => {
  it("control: the hook directory is populated", () => {
    // Guards against a moved directory turning every assertion below into a
    // vacuous pass over an empty list.
    expect(files.length).toBeGreaterThan(15);
    expect(files).toContain("season-close-scheduler.ts");
  });

  it.each(files)("%s mounts a route at its own path", (file) => {
    const src = readFileSync(join(HOOK_DIR, file), "utf8");
    const slug = file.replace(/\.tsx?$/, "");
    const expectedPath = `/api/public/hooks/${slug}`;

    expect(src, `${file} never calls createFileRoute — the URL will 404`).toContain(
      "createFileRoute",
    );
    const registered = src.match(/createFileRoute\(\s*["'`]([^"'`]+)["'`]\s*\)/);
    expect(registered?.[1], `${file} registers no literal route path`).toBeTruthy();
    expect(registered![1]).toBe(expectedPath);
  });
});
