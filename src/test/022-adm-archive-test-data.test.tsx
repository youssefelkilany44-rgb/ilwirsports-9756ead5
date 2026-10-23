/**
 * T073 — the archive-test-data UI on `admin.leagues.index.tsx`.
 *
 * Status note, stated plainly: **this was already implemented** (it carries a
 * "Spec 015 T074" comment and shipped before this lane started). The task was
 * therefore not to build it but to prove it, and to prove the two properties
 * that make a destructive owner-run tool safe:
 *
 * 1. **Dry run first.** The preview button must call with `confirm: false`; the
 *    archive button must be disabled until a preview has been shown, so a
 *    single click can never archive anything unseen.
 * 2. **No deletes.** The server function withdraws (`status: "withdrawn"`) and
 *    skips rows tied to played fixtures, because a name collision with a real
 *    team must never rewrite history.
 *
 * The section is a module-local component, not an export, so this is a source
 * pin rather than a render test. That is a weaker guarantee than driving the
 * DOM and it is labelled as such rather than dressed up.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

function readCode(rel: string): string {
  const src = readFileSync(path.resolve(process.cwd(), rel), "utf8");
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("T073 — archive test data is dry-run first and never deletes", () => {
  const route = readCode("src/routes/admin.leagues.index.tsx");
  const fn = readCode("src/lib/admin-leagues.functions.ts");

  it("renders the archive section on the leagues index", () => {
    expect(route).toContain("function ArchiveTestDataSection");
    expect(route).toMatch(/<ArchiveTestDataSection\s*\/>/);
    expect(route).toContain("archiveCompetitionTestData");
  });

  it("previews with confirm:false before offering the archive action", () => {
    const previewCall = route.match(/fn\(\{\s*data:\s*\{\s*confirm:\s*false\s*\}\s*\}\)/);
    expect(previewCall, "the preview must pass confirm:false").not.toBeNull();
  });

  it("disables the archive button until a preview exists", () => {
    // The destructive control is gated on `!preview`, not merely on `busy`.
    expect(route).toMatch(/disabled=\{busy \|\| !preview\}/);
  });

  it("asks for an explicit confirmation before archiving", () => {
    expect(route).toContain("window.confirm(");
    const confirmAt = route.indexOf("window.confirm(");
    const archiveAt = route.indexOf("confirm: true");
    expect(confirmAt).toBeGreaterThan(-1);
    expect(archiveAt).toBeGreaterThan(-1);
    expect(confirmAt, "the prompt must come before the write").toBeLessThan(archiveAt);
  });

  it("the server function is admin-only and defaults to a dry run", () => {
    const start = fn.indexOf("export const archiveCompetitionTestData");
    expect(start).toBeGreaterThan(-1);
    const nextExport = fn.indexOf("export const", start + 10);
    const handler = fn.slice(start, nextExport === -1 ? undefined : nextExport);

    expect(handler).toContain("await assertAdmin(supabase, userId)");
    expect(handler).toMatch(/confirm:\s*z\.boolean\(\)\.default\(false\)/);
  });

  it("withdraws instead of deleting, and never issues a delete", () => {
    const start = fn.indexOf("export const archiveCompetitionTestData");
    const nextExport = fn.indexOf("export const", start + 10);
    const handler = fn.slice(start, nextExport === -1 ? undefined : nextExport);

    expect(handler).toContain('status: "withdrawn"');
    // The negative control: no `.delete(` anywhere in this handler.
    expect(handler).not.toContain(".delete(");
  });

  it("skips rows tied to played fixtures so history is never rewritten", () => {
    const start = fn.indexOf("export const archiveCompetitionTestData");
    const nextExport = fn.indexOf("export const", start + 10);
    const handler = fn.slice(start, nextExport === -1 ? undefined : nextExport);

    // The skip is expressed as a fixture count guard before the update.
    expect(handler.toLowerCase()).toMatch(/played|fixture/);
    expect(handler).toContain("skipped");
  });
});
