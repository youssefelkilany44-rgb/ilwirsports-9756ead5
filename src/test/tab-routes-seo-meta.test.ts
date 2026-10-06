import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * SEO regression: every primary tab route MUST keep a unique meta description,
 * unique og:title / og:description, a self-referencing og:url, and a
 * self-referencing canonical link. Drift here caused
 * agent_metadata:metadata_quality and agent_metadata:social_preview findings.
 */

const ROUTES = [
  { file: "src/routes/_tabs.sessions.tsx", url: "https://ilwirsports.app/sessions" },
  { file: "src/routes/_tabs.clubs.tsx", url: "https://ilwirsports.app/clubs" },
  { file: "src/routes/_tabs.store.tsx", url: "https://ilwirsports.app/store" },
];

function read(file: string) {
  return readFileSync(resolve(process.cwd(), file), "utf8");
}

function extract(src: string, key: string, attr: "name" | "property"): string | null {
  const re = new RegExp(`\\{\\s*${attr}:\\s*["']${key}["']\\s*,\\s*content:\\s*["']([^"']+)["']`);
  return src.match(re)?.[1] ?? null;
}

function canonical(src: string): string | null {
  return src.match(/rel:\s*["']canonical["']\s*,\s*href:\s*["']([^"']+)["']/)?.[1] ?? null;
}

function hubArgs(src: string) {
  const block = src.slice(src.indexOf("buildHubHead({"));
  const str = (key: string) => {
    const m = block.match(new RegExp(`\\b${key}:\\s*\\n?\\s*"([^"]+)"`));
    return m?.[1] ?? null;
  };
  return {
    path: str("path"),
    title: str("title"),
    description: str("description"),
    ogDescription: str("ogDescription"),
  };
}

describe("tab routes SEO metadata", () => {
  const seen = {
    description: new Set<string>(),
    ogTitle: new Set<string>(),
    ogDescription: new Set<string>(),
  };

  for (const { file, url } of ROUTES) {
    it(`${file} has unique description + og tags + self-referencing canonical/og:url`, () => {
      const src = read(file);
      // Spec 016: hubs may build their head with buildHubHead(); read the
      // literal arguments in that case and derive the emitted tags exactly as
      // the helper does (og:description falls back to description, og:url and
      // canonical are ORIGIN + path). Every assertion below is unchanged.
      const hub = src.includes("buildHubHead({") ? hubArgs(src) : null;

      const description = hub ? hub.description : extract(src, "description", "name");
      const ogTitle = hub ? hub.title : extract(src, "og:title", "property");
      const ogDescription = hub ? (hub.ogDescription ?? hub.description) : extract(src, "og:description", "property");
      const ogUrl = hub ? `https://ilwirsports.app${hub.path}` : extract(src, "og:url", "property");
      const canon = hub ? `https://ilwirsports.app${hub.path}` : canonical(src);

      expect(description, `${file} missing meta description`).toBeTruthy();
      expect(ogTitle, `${file} missing og:title`).toBeTruthy();
      expect(ogDescription, `${file} missing og:description`).toBeTruthy();
      expect(ogUrl, `${file} missing og:url`).toBe(url);
      expect(canon, `${file} missing self-referencing canonical`).toBe(url);

      expect(description!.length).toBeGreaterThanOrEqual(50);
      expect(description!.length).toBeLessThanOrEqual(200);

      expect(seen.description.has(description!), `${file} reuses description`).toBe(false);
      expect(seen.ogTitle.has(ogTitle!), `${file} reuses og:title`).toBe(false);
      expect(seen.ogDescription.has(ogDescription!), `${file} reuses og:description`).toBe(false);

      seen.description.add(description!);
      seen.ogTitle.add(ogTitle!);
      seen.ogDescription.add(ogDescription!);
    });
  }
});
