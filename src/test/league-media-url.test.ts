import { describe, expect, it } from "vitest";
import { LEAGUE_MEDIA_HOST_ALLOWLIST, validateLeagueMediaUrl } from "@/lib/leagues/media-url";

/** A valid input, overridden per case. Shape: pasted link + label + kind. */
const input = (overrides: Record<string, unknown> = {}) => ({
  url: "https://youtube.com/watch?v=abc123",
  label: "Full match replay",
  kind: "full_match",
  ...overrides,
});

describe("validateLeagueMediaUrl — accepted links", () => {
  it("accepts https on an allow-listed host", () => {
    const r = validateLeagueMediaUrl(input());
    expect(r.ok).toBe(true);
  });

  it("accepts every initial allow-listed host over https", () => {
    for (const host of [
      "youtube.com",
      "m.youtube.com",
      "youtu.be",
      "photos.app.goo.gl",
      "photos.google.com",
    ]) {
      const r = validateLeagueMediaUrl(input({ url: `https://${host}/x` }));
      expect(r.ok, host).toBe(true);
    }
  });

  it("exports the initial allow-list exactly (Veo host not yet confirmed)", () => {
    expect([...LEAGUE_MEDIA_HOST_ALLOWLIST].sort()).toEqual(
      ["m.youtube.com", "photos.app.goo.gl", "photos.google.com", "www.youtube.com", "youtu.be", "youtube.com"].sort(),
    );
  });

  it("accepts each documented kind", () => {
    for (const kind of ["full_match", "veo", "gallery"]) {
      expect(validateLeagueMediaUrl(input({ kind })).ok, kind).toBe(true);
    }
  });
});

describe("validateLeagueMediaUrl — refused schemes", () => {
  it.each([
    ["http", "http://youtube.com/watch?v=abc"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:text/html;base64,PHNjcmlwdD4="],
    ["file", "file:///etc/passwd"],
  ])("refuses %s: scheme", (_name, url) => {
    const r = validateLeagueMediaUrl(input({ url }));
    expect(r.ok).toBe(false);
  });
});

describe("validateLeagueMediaUrl — host and URL hygiene", () => {
  it("refuses an unknown host", () => {
    const r = validateLeagueMediaUrl(input({ url: "https://example.com/clip" }));
    expect(r.ok).toBe(false);
  });

  it("refuses a look-alike host that only ends with an allowed name", () => {
    const r = validateLeagueMediaUrl(input({ url: "https://evil-youtube.com/watch?v=abc" }));
    expect(r.ok).toBe(false);
  });

  it("refuses credentials embedded in the URL", () => {
    const r = validateLeagueMediaUrl(
      input({ url: "https://user:pass@www.youtube.com/watch?v=abc" }),
    );
    expect(r.ok).toBe(false);
  });

  it("refuses a string that is not a parseable URL", () => {
    expect(validateLeagueMediaUrl(input({ url: "not a url" })).ok).toBe(false);
  });

  it("refuses an empty url", () => {
    expect(validateLeagueMediaUrl(input({ url: "   " })).ok).toBe(false);
  });

  it("refuses a URL longer than 2048 characters", () => {
    const long = `https://www.youtube.com/watch?v=${"a".repeat(2100)}`;
    expect(validateLeagueMediaUrl(input({ url: long })).ok).toBe(false);
  });
});

describe("validateLeagueMediaUrl — label and kind", () => {
  it("accepts a label of exactly 60 characters", () => {
    const label = "a".repeat(60);
    expect(validateLeagueMediaUrl(input({ label })).ok).toBe(true);
  });

  it("refuses a label over 60 characters", () => {
    const label = "a".repeat(61);
    const r = validateLeagueMediaUrl(input({ label }));
    expect(r.ok).toBe(false);
  });

  it("refuses a non-string label", () => {
    expect(validateLeagueMediaUrl(input({ label: 42 })).ok).toBe(false);
  });

  it.each(["highlights", "FULL_MATCH", "", "photo", undefined])(
    "refuses kind %j outside full_match|veo|gallery",
    (kind) => {
      expect(validateLeagueMediaUrl(input({ kind })).ok).toBe(false);
    },
  );
});

describe("validateLeagueMediaUrl — no file-input shape", () => {
  it("refuses a File-like object in place of a URL string", () => {
    const r = validateLeagueMediaUrl(
      input({ url: { name: "match.mp4", size: 1024, type: "video/mp4" } }),
    );
    expect(r.ok).toBe(false);
  });

  it("refuses an input that carries a file, files or blob field", () => {
    for (const key of ["file", "files", "blob", "upload"]) {
      const r = validateLeagueMediaUrl({ ...input(), [key]: {} });
      expect(r.ok, key).toBe(false);
    }
  });

  it("accepts the www. YouTube host people actually paste", () => {
    expect(validateLeagueMediaUrl(input({ url: "https://www.youtube.com/watch?v=abc123" })).ok).toBe(true);
  });

  it("refuses a non-object input", () => {
    expect(validateLeagueMediaUrl("https://www.youtube.com/watch?v=a").ok).toBe(false);
    expect(validateLeagueMediaUrl(null).ok).toBe(false);
  });
});
