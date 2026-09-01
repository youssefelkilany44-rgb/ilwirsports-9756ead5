import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * 004 T015/T016 — FR-E01, FR-E02: the club room must not fabricate.
 *
 * The club room shipped four separate fabrications over a schema that has no
 * club chat table at all:
 *
 *   1. A message composer whose <input> had no value/onChange and whose Send
 *      button had no onClick — every message a member typed was silently
 *      destroyed, beneath copy promising "your crew will see it the moment they
 *      open ILWIR".
 *   2. A pulsing "Live" badge over that non-existent feed.
 *   3. An online count computed as Math.round(member_count * 0.18) — a number
 *      invented from thin air and rendered as "N online" and "N active".
 *   4. A hardcoded chip reading "Live · 4 talking" for a "Tactical room"
 *      feature that does not exist.
 *
 * Principle V (fail closed, no fabrication) and Principle IX (shipped means
 * reachable). These assertions are deliberately source-level: the defect was a
 * missing handler and an invented number, and both are visible in the source
 * without standing up a router, a server function, and seven dictionaries.
 */

const ROOM = "src/routes/clubs_.$clubId.room.tsx";
const SEVEN_LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const;

function readSrc(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("club room — honest state (FR-E01)", () => {
  it("ships no message composer", () => {
    const src = readSrc(ROOM);
    expect(src, "the Send button must be gone").not.toContain('aria-label="Send"');
    expect(src, "the message input must be gone").not.toMatch(/placeholder=\{`Message /);
  });

  it("makes no claim that messages are delivered", () => {
    const src = readSrc(ROOM);
    // Only the explanatory comment may mention the removed behaviour, so assert
    // on the rendered strings rather than the whole file.
    const rendered = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(rendered).not.toContain("warming up");
    expect(rendered).not.toContain("your crew will see it");
    expect(rendered).not.toMatch(/>\s*Live\s*</);
  });

  it("invents no presence count", () => {
    // Comments are stripped first: the explanatory comment left in the route
    // names the removed formula on purpose, and that record should survive.
    const rendered = readSrc(ROOM)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "")
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    expect(rendered, "onlineCount was member_count * 0.18").not.toMatch(/onlineCount/);
    expect(rendered, "member_count must not be scaled into a fake presence figure").not.toMatch(
      /member_count[^\n]*\*\s*0\./,
    );
  });

  it("hardcodes no fake activity strings", () => {
    const rendered = readSrc(ROOM)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(rendered).not.toContain("4 talking");
    expect(rendered).not.toContain("Tactical room");
    expect(rendered).not.toContain("Crew lounge");
  });

  it("keeps the real content: announcements, pinned announcement, rankings", () => {
    const src = readSrc(ROOM);
    expect(src, "announcements are real data and must survive").toContain("announcements");
    expect(src, "the pinned announcement must survive").toContain("pinned");
    expect(src, "rankings are real data and must survive").toContain("rankings");
  });

  it("states the unavailable reason through i18n in all seven locales", () => {
    const src = readSrc(ROOM);
    expect(src).toContain("club.room.chat.unavailableTitle");
    const dict = readSrc("src/lib/i18n.tsx");
    for (const key of [
      "club.room.chat.heading",
      "club.room.chat.unavailableTitle",
      "club.room.chat.unavailableBody",
    ]) {
      const count = dict.split(`"${key}"`).length - 1;
      expect(count, `${key} must exist once per locale`).toBe(SEVEN_LOCALES.length);
    }
  });
});

describe("no control accepts input it cannot persist (FR-E02)", () => {
  /**
   * The failure mode is specific and mechanical: a motion.button carries a
   * whileTap animation, so it visibly responds to touch, while having no
   * onClick — it looks alive and does nothing. Scan the club and session
   * surfaces for that exact shape.
   */
  const SURFACES = [
    ROOM,
    "src/routes/clubs.$clubId.tsx",
    "src/routes/clubs.new.tsx",
  ];

  it("no motion.button has whileTap without a bound handler", () => {
    const offenders: string[] = [];
    for (const file of SURFACES) {
      let src: string;
      try {
        src = readSrc(file);
      } catch {
        continue; // surface not present in this tree
      }
      // Each <motion.button ...> opening tag, non-greedy to the closing angle.
      const tags = src.match(/<motion\.button[\s\S]*?>/g) ?? [];
      for (const tag of tags) {
        if (tag.includes("whileTap") && !/onClick|onPointerDown|type="submit"/.test(tag)) {
          offenders.push(`${file}: ${tag.replace(/\s+/g, " ").slice(0, 90)}`);
        }
      }
    }
    expect(offenders, `unbound tap-animated controls:\n${offenders.join("\n")}`).toEqual([]);
  });
});
