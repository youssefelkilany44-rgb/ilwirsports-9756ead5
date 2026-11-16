import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ROOT = readFileSync("src/routes/__root.tsx", "utf8");

describe("admin shell does not inherit customer overlays", () => {
  it("suppresses the membership Playbook pill on every admin route", () => {
    expect(ROOT).toContain('const isAdminSurface = pathname.startsWith("/admin")');
    expect(ROOT).toContain("!isStoreSurface && !isAdminSurface && !isChatSurface(pathname) && <PlaybookPill />");
  });
});
