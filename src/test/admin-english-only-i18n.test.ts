import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { useAdminI18n } from "@/lib/admin-i18n";

function adminFiles(): string[] {
  const out: string[] = [];
  for (const f of readdirSync("src/routes")) if (/^admin[.].*[.]tsx$|^admin[.]tsx$/.test(f)) out.push(`src/routes/${f}`);
  for (const f of readdirSync("src/components/admin")) if (f.endsWith(".tsx")) out.push(`src/components/admin/${f}`);
  return out;
}

describe("admin is English-only", () => {
  it("no admin surface reads the visitor's locale through useI18n from @/lib/i18n", () => {
    const offenders = adminFiles().filter((f) =>
      /import\s*\{[^}]*\buseI18n\b[^}]*\}\s*from\s*"@\/lib\/i18n"/.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
  it("useAdminI18n is exported and fixed to English", () => {
    expect(typeof useAdminI18n).toBe("function");
    expect(readFileSync("src/lib/admin-i18n.ts", "utf8")).toContain('translate("en"');
  });
});
