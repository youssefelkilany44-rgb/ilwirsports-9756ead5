import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("clubs search debounce", () => {
  const src = readFileSync(
    resolve(__dirname, "../routes/_tabs.clubs.tsx"),
    "utf8",
  );

  it("imports useDebounce", () => {
    expect(src).toMatch(/from\s+["']@\/hooks\/use-debounce["']/);
  });

  it("derives a debouncedSearch from the raw input", () => {
    expect(src).toMatch(/useDebounce\(\s*search\s*,\s*\d+\s*\)/);
  });

  it("wires the discover query and server call to the debounced value", () => {
    // queryKey starts with debouncedSearch (sport/city filters may follow), NOT raw search
    expect(src).toMatch(/queryKey:\s*\[\s*["']clubs["']\s*,\s*debouncedSearch\b/);
    expect(src).toMatch(/fetchAll\(\{\s*data:\s*\{[\s\S]*?debouncedSearch/);
    expect(src).not.toMatch(/queryKey:\s*\[\s*["']clubs["']\s*,\s*search\s*[,\]]/);
  });

  it("keeps the input bound to the immediate local state for responsiveness", () => {
    expect(src).toMatch(/value=\{search\}/);
    expect(src).toMatch(/onChange=\{\(e\)\s*=>\s*setSearch\(e\.target\.value\)\}/);
  });
});
