import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * The domain dictionaries are split across `src/lib/i18n/domains/*.ts` and
 * assembled by `src/lib/i18n-domain-resources.ts`. Source-text tests that look
 * for a key literal must read the assembler plus every domain file, or they go
 * red the moment a key moves into a domain file.
 */
export function readDomainResourceSource(root = process.cwd()): string {
  const domainsDir = resolve(root, "src/lib/i18n/domains");
  const files = readdirSync(domainsDir)
    .filter((name) => name.endsWith(".ts"))
    .sort()
    .map((name) => join(domainsDir, name));
  return [resolve(root, "src/lib/i18n-domain-resources.ts"), ...files]
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
}
