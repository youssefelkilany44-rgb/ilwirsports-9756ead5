import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(process.cwd(), "src/routes/admin.users.tsx"), "utf8");

describe("admin users command-sheet lifecycle", () => {
  it("never issues a detail or extras request for a null user id", () => {
    expect(source).toMatch(/enabled:\s*open\s*&&\s*Boolean\(userId\)/);
    expect(source).not.toMatch(/userId:\s*userId!/);
    expect(source.match(/userId\s*\?\s*detailFn/g)).toHaveLength(1);
    expect(source.match(/userId\s*\?\s*extrasFn/g)).toHaveLength(1);
  });

  it("uses the current user id in each query key so A→close→B cannot refetch A", () => {
    expect(source).toMatch(/queryKey:\s*\["admin-user-detail",\s*userId\]/);
    expect(source).toMatch(/queryKey:\s*\["admin-user-extras",\s*userId\]/);
  });

  it("shows an explicit retry state instead of treating a failed detail query as missing data", () => {
    expect(source).toMatch(/detailQ\.isError\s*\|\|\s*extrasQ\.isError/);
    expect(source).toMatch(/Failed to load this player/);
    expect(source).toMatch(/void Promise\.all\(\[detailQ\.refetch\(\), extrasQ\.refetch\(\)\]\)/);
    expect(source).toMatch(/Try again/);
  });

  it("keeps one semantic keyboard control for opening the sheet", () => {
    expect(source).toMatch(/Open command sheet/);
    expect(source).not.toMatch(/<TableRow[\s\S]{0,180}onClick=\{\(\)\s*=>\s*setOpenUserId/);
  });
});
