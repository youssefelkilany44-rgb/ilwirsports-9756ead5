import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/routes/admin.seo-dispatch.tsx", "utf8");

describe("admin seo-dispatch survives an error body without env", () => {
  it("never dereferences diag.env without optional chaining", () => {
    expect(src).not.toMatch(/diag\.env\.(repoCurrent|seoDispatchKey|expectedRepo)/);
  });
  it("normalises the response so env is always an object", () => {
    expect(src).toMatch(/env: \(raw\?\.env \?\? \{\}\)/);
  });
  it("shows an error state with a retry hint", () => {
    expect(src).toContain('data-testid="diag-error"');
  });
});
