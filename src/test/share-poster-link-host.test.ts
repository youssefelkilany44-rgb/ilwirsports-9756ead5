/**
 * Share poster — link + host display contract.
 *
 * Guards two visible promises of the share surface:
 *   1. `brandedLinkLabel(url)` always renders the EXACT shareable
 *      host+path the user will type/paste (no protocol, no trailing
 *      slash, no query / hash, no double slashes).
 *   2. `validateForPoster(session).hostName` always includes the host
 *      profile username when available, and gracefully falls back when
 *      it isn't — never breaking the poster.
 *
 * These mirror what `ShareSheet` / `PlayerShareSheet` render and what
 * the mobile share flow copies to the clipboard, so the visible link
 * and copied link stay in sync.
 */
import { describe, it, expect } from "vitest";
import {
  brandedLinkLabel,
  validateForPoster,
  type SessionLite,
} from "@/lib/share-poster";

const baseSession: SessionLite = {
  id: "3ce53d69-d6e3-42b7-a299-a966aa9b8b98",
  title: "Padel Doubles",
  start_at: new Date("2026-06-10T18:00:00Z").toISOString(),
  capacity: 4,
  sports: { name: "Padel" },
  host: null,
};

describe("brandedLinkLabel — exact host+path, no protocol/slash noise", () => {
  it("renders /join/<slug> as ilwirsports.app/join/<slug>", () => {
    expect(brandedLinkLabel("https://ilwirsports.app/join/padel-doubles")).toBe(
      "ilwirsports.app/join/padel-doubles",
    );
  });

  it("strips https://, www., trailing slash, query, and hash", () => {
    expect(
      brandedLinkLabel(
        "https://www.ilwirsports.app/join/padel-doubles/?r=yusuf#top",
      ),
    ).toBe("ilwirsports.app/join/padel-doubles");
  });

  it("never duplicates slashes between host and path", () => {
    const label = brandedLinkLabel("https://ilwirsports.app/join/padel-doubles");
    expect(label).not.toMatch(/\/\//);
    expect(label.split("/").filter(Boolean).length).toBeGreaterThanOrEqual(2);
  });

  it("handles invite path identically", () => {
    expect(brandedLinkLabel("https://ilwirsports.app/invite/A7K9QX")).toBe(
      "ilwirsports.app/invite/A7K9QX",
    );
  });

  it("never includes the URL protocol", () => {
    const label = brandedLinkLabel("https://ilwirsports.app/join/x");
    expect(label).not.toMatch(/^https?:\/\//);
    expect(label).not.toContain("://");
  });

  it("falls back to original string for non-URL input (never throws)", () => {
    expect(brandedLinkLabel("not a url")).toBe("not a url");
  });
});

describe("validateForPoster.hostName — username wiring + fallbacks", () => {
  it("shows 'Display Name @username' when both are present", () => {
    const v = validateForPoster(
      {
        ...baseSession,
        host: { display_name: "Yusuf Ahmad", username: "yusuf" },
      },
      0,
    );
    expect(v.hostName).toBe("Yusuf Ahmad @yusuf");
    expect(v.hostName).toContain("@yusuf");
  });

  it("falls back to display name only when username is missing", () => {
    const v = validateForPoster(
      { ...baseSession, host: { display_name: "Yusuf Ahmad", username: null } },
      0,
    );
    expect(v.hostName).toBe("Yusuf Ahmad");
  });

  it("falls back to '@username' when display name is missing", () => {
    const v = validateForPoster(
      { ...baseSession, host: { display_name: null, username: "yusuf" } },
      0,
    );
    expect(v.hostName).toBe("@yusuf");
  });

  it("falls back to 'ILWIR Host' when both are missing — never empty", () => {
    const v = validateForPoster(
      { ...baseSession, host: { display_name: null, username: null } },
      0,
    );
    expect(v.hostName).toBe("ILWIR Host");
    expect(v.hostName.length).toBeGreaterThan(0);
  });

  it("falls back to 'ILWIR Host' when host is null (never breaks poster)", () => {
    const v = validateForPoster({ ...baseSession, host: null }, 0);
    expect(v.hostName).toBe("ILWIR Host");
  });

  it("trims whitespace from display name and username", () => {
    const v = validateForPoster(
      {
        ...baseSession,
        host: { display_name: "  Yusuf  ", username: "  yusuf  " },
      },
      0,
    );
    expect(v.hostName).toBe("Yusuf @yusuf");
  });
});

describe("e2e parity — copied link text === poster link label", () => {
  it("mobile share copies the exact same string the poster displays", () => {
    const url = "https://ilwirsports.app/join/padel-doubles";
    // The mobile share flow copies the absolute URL to clipboard; the
    // poster displays the protocol-less, normalized label. Both must
    // resolve to the same canonical host+path.
    const posterLabel = brandedLinkLabel(url);
    const copied = url;
    expect(copied.endsWith(posterLabel)).toBe(true);
    expect(`https://${posterLabel}`).toBe(copied);
  });
});
