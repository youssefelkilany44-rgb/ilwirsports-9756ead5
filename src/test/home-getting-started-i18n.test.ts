import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";

const KEYS = ["eyebrow","title","intro","s1.t","s1.b","s2.t","s2.b","s3.t","s3.b","cta1","cta2","o.pre","o.l1","o.mid","o.l2","o.post"].map((k) => `hgs.${k}`);
const LOCALES = ["en","ms","ar","id","tr","ur","fr","zh"] as const;

describe("home getting-started block is localized", () => {
  it("every key resolves in all 8 locales and only non-English locales differ from English", () => {
    for (const key of KEYS) {
      const en = translate("en", key);
      expect(en, key).not.toBe(key);
      for (const loc of LOCALES) {
        const v = translate(loc, key);
        expect(v, `${loc}:${key}`).not.toBe(key);
        expect(v.length, `${loc}:${key}`).toBeGreaterThan(3);
        if (loc !== "en") expect(v, `${loc}:${key}`).not.toBe(en);
      }
    }
  });
  it("keeps the English heading and link labels the SEO test relies on", () => {
    expect(translate("en", "hgs.title")).toBe("How to find and join a session");
    expect(translate("en", "hgs.cta1")).toBe("Browse upcoming sessions");
  });
});
