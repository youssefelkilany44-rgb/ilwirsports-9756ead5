import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  HONOURS_CODE_LS_KEY,
  HONOURS_PILLARS,
  acceptHonoursCode,
  hasAcceptedHonoursCode,
} from "@/lib/honours-code";
import { sponsorTierKey, sponsorTierLabel, sponsorTierPillClass } from "@/lib/sponsor-tier";
import { SOCIAL_RAIL_ORDER, orderSocialLinks } from "@/components/clubs/ClubSocialLinks";

describe("ILWIR Honours code acceptance", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("starts un-accepted and records acceptance once", () => {
    expect(hasAcceptedHonoursCode()).toBe(false);
    const stamp = acceptHonoursCode(new Date("2026-08-24T09:00:00.000Z"));
    expect(stamp).toBe("2026-08-24T09:00:00.000Z");
    expect(hasAcceptedHonoursCode()).toBe(true);
    expect(localStorage.getItem(HONOURS_CODE_LS_KEY)).toBe("2026-08-24T09:00:00.000Z");
  });

  it("carries the five pillars the Honours spec names", () => {
    expect(HONOURS_PILLARS.map((p) => p.key)).toEqual([
      "punctuality",
      "sportsmanship",
      "respect",
      "minors",
      "harassment",
    ]);
    // Every pillar must actually say something — an empty body is a broken modal.
    HONOURS_PILLARS.forEach((p) => {
      expect(p.title.length).toBeGreaterThan(3);
      expect(p.body.length).toBeGreaterThan(20);
    });
  });

  it("is versioned, so a future revision can re-prompt without wiping storage", () => {
    expect(HONOURS_CODE_LS_KEY).toMatch(/^ilwir:honours-code:v\d+$/);
  });

  describe("fails OPEN when storage is unavailable", () => {
    let original: Storage;
    beforeEach(() => {
      original = window.localStorage;
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new Error("SecurityError: storage disabled");
        },
      });
    });
    afterEach(() => {
      Object.defineProperty(window, "localStorage", { configurable: true, value: original });
    });

    it("never traps a player behind the gate", () => {
      // A player in private mode must still be able to report a real match.
      expect(hasAcceptedHonoursCode()).toBe(true);
      expect(acceptHonoursCode()).toBeNull();
    });
  });
});

describe("Honours gate is wired to the first result submission", () => {
  const route = readFileSync(
    join(process.cwd(), "src/routes/flexmatch.$leagueId.$matchId.tsx"),
    "utf8",
  );
  const modal = readFileSync(
    join(process.cwd(), "src/components/leagues/HonoursCodeOfConductModal.tsx"),
    "utf8",
  );

  it("checks acceptance before sending, and resumes the submit after agreeing", () => {
    expect(route).toContain("hasAcceptedHonoursCode()");
    expect(route).toContain("<HonoursCodeOfConductModal");
    // Agreeing must complete the interrupted submit — not make the player tap twice.
    expect(route).toContain("void send()");
  });

  it("cannot be dismissed by the backdrop — agreeing is the only way through", () => {
    expect(modal).toContain("dismissOnBackdrop={false}");
    expect(modal).toContain("hideClose");
    expect(modal).toContain("I Agree to ILWIR Honours");
  });

  it("never names the legacy competition", () => {
    expect(modal).not.toMatch(/\bKotam\b/i);
  });
});

describe("sponsor tier presentation", () => {
  it("maps premium synonyms onto gold and partner synonyms onto emerald", () => {
    expect(sponsorTierKey("Gold")).toBe("gold");
    expect(sponsorTierKey(" PLATINUM ")).toBe("gold");
    expect(sponsorTierKey("emerald")).toBe("emerald");
    expect(sponsorTierKey("Official")).toBe("emerald");
  });

  it("falls back to a neutral pill for anything unrecognised or absent", () => {
    expect(sponsorTierKey("bronze")).toBe("standard");
    expect(sponsorTierKey(null)).toBe("standard");
    expect(sponsorTierKey("")).toBe("standard");
    expect(sponsorTierPillClass(null)).toContain("border-border");
  });

  it("gives gold and emerald distinct palettes", () => {
    expect(sponsorTierPillClass("gold")).toContain("gold");
    expect(sponsorTierPillClass("emerald")).toContain("primary");
    expect(sponsorTierPillClass("gold")).not.toBe(sponsorTierPillClass("emerald"));
  });

  it("title-cases the label and stays silent when there is no tier", () => {
    expect(sponsorTierLabel("GOLD")).toBe("Gold");
    expect(sponsorTierLabel("  ")).toBeNull();
    expect(sponsorTierLabel(undefined)).toBeNull();
  });
});

describe("club detail renders what its query already fetched", () => {
  const route = readFileSync(join(process.cwd(), "src/routes/clubs.$clubId.tsx"), "utf8");

  it("shows reliability in the hero, matching the clubs list", () => {
    // getClubDetail selects `*`, so reliability_pct was fetched and discarded.
    expect(route).toContain('t("clubs.reliability"');
    // Nullable — the lazy job may not have computed it yet; never render a fake 0%.
    expect(route).toContain('typeof (c as any).reliability_pct === "number"');
  });

  it("uses the sponsor tier and website the query projects", () => {
    expect(route).toContain("sponsorTierPillClass");
    expect(route).toContain("sponsorTierLabel");
    expect(route).toContain("s.website");
    // External sponsor links must not leak the app via window.opener.
    expect(route).toContain('rel="noopener noreferrer nofollow sponsored"');
  });
});

describe("club social rail", () => {
  it("orders links community-first and drops unknown platforms", () => {
    const out = orderSocialLinks([
      { platform: "website", url: "https://a" },
      { platform: "discord", url: "https://b" }, // not in the server enum
      { platform: "instagram", url: "https://c" },
      { platform: "whatsapp", url: "https://d" },
    ]);
    expect(out.map((l) => l.platform)).toEqual(["whatsapp", "instagram", "website"]);
  });

  it("de-duplicates a platform and ignores rows with no url", () => {
    const out = orderSocialLinks([
      { platform: "tiktok", url: "https://one" },
      { platform: "tiktok", url: "https://two" },
      { platform: "facebook", url: "" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].url).toBe("https://one");
  });

  it("covers exactly the platforms the server enum accepts", () => {
    const server = readFileSync(join(process.cwd(), "src/lib/clubs.functions.ts"), "utf8");
    const block = server.slice(server.indexOf("const SOCIAL_PLATFORMS"));
    SOCIAL_RAIL_ORDER.forEach((p) => {
      expect(block.slice(0, 400)).toContain(`"${p}"`);
    });
  });
});
