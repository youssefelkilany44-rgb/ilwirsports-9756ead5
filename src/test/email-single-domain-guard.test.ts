import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MAIL_DOMAIN } from "@/lib/email/router";

/**
 * 004 C1: the admin Email Health panel must name the real sender domain.
 *
 * The panel once hardcoded `mail.ilwirsports.app` while the router sent from
 * `updates.ilwirsports.app` — the exact screen an operator opens to diagnose
 * an email outage reported the opposite of what the code did. The panel now
 * renders the single `MAIL_DOMAIN` constant; this guard fails if any site
 * restates the domain by hand again.
 */
const SITES = [
  "src/routes/admin.email-domains.tsx",
  "src/lib/email/dual-domain-health.functions.ts",
  "src/lib/email/router.ts",
] as const;

describe("004 C1: single-source email domain", () => {
  it("routes all mail through one declared MAIL_DOMAIN", () => {
    expect(MAIL_DOMAIN).toBe("updates.ilwirsports.app");
  });

  it("no email-health site hardcodes the dead mail.ilwirsports.app domain", () => {
    const violations: string[] = [];
    for (const rel of SITES) {
      const src = readFileSync(resolve(process.cwd(), rel), "utf8");
      // The canonical declaration in router.ts is allowed; a restated literal
      // anywhere else (heading copy, comment, second constant) is the bug back.
      const lines = src.split("\n");
      lines.forEach((line, i) => {
        if (line.includes("mail.ilwirsports.app")) {
          violations.push(`${rel}:${i + 1}: ${line.trim().slice(0, 100)}`);
        }
      });
    }
    expect(violations, `Stale domain literals:\n${violations.join("\n")}`).toEqual([]);
  });

  it("the admin panel renders the constant, not a restated string", () => {
    const src = readFileSync(resolve(process.cwd(), "src/routes/admin.email-domains.tsx"), "utf8");
    expect(src).toMatch(/\{MAIL_DOMAIN\}/);
    expect(src).toMatch(/from ["']@\/lib\/email\/router["']/);
  });

  it("NEGATIVE CONTROL: the detector bites on a restated literal", () => {
    const violating = `All email (auth + app) on mail.ilwirsports.app via Lovable.`;
    expect(
      violating.split("\n").filter((l) => l.includes("mail.ilwirsports.app")),
    ).toHaveLength(1);
    const clean = `All email (auth + app) on {MAIL_DOMAIN} via Lovable.`;
    expect(clean.includes("mail.ilwirsports.app")).toBe(false);
  });
});
