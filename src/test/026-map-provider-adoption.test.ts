import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const MAP_FILES = [
  ["sessions map route", "src/routes/sessions.map.tsx"],
  ["premium session map", "src/components/sessions/PremiumSessionMap.tsx"],
  ["venue live map", "src/components/sessions/VenueLiveMapCard.tsx"],
] as const;

function readSource(relativePath: string): string {
  return readFileSync(path.resolve(process.cwd(), relativePath), "utf8");
}

describe("session maps share the configured tile provider", () => {
  it.each(MAP_FILES)("%s uses the shared provider", (_label, relativePath) => {
    const source = readSource(relativePath);

    expect(source).not.toMatch(/https?:\/\/tile\.openstreetmap\.org\//);
    expect(source).toMatch(
      /import\s*\{[^}]*\bcreateBaseLayer\b[^}]*\}\s*from\s*["']@\/lib\/map\/tile-provider["']/,
    );
  });
});
