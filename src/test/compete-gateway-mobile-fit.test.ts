/**
 * The three Compete gateway cards ran off the right edge of every phone.
 *
 * Found by rendering /compete at 375px, not by reading the file. The cards
 * measured 414px inside a 288px grid cell, so the chevron on all three was cut
 * off. The cause is the one that always causes this:
 *
 *   a grid item's default `min-width: auto` refuses to shrink below its
 *   content's min-content width, and each card holds a `truncate` line —
 *   "Tennis · Padel · Badminton · Pickleball — singles & doubles" — which is
 *   `white-space: nowrap`. The track grew to fit the whole string.
 *
 * `truncate` looks like it protects against this and does the opposite: it
 * makes the text unbreakable, so the parent has to be told it may shrink.
 *
 * And the reason it survived a visual pass: `body { overflow-x: hidden }`
 * clips the overflow instead of producing a scrollbar, so the page looked
 * fine — it was just quietly missing its right-hand column.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(resolve(process.cwd(), "src/routes/compete.tsx"), "utf8");

describe("the compete gateway fits a 375px screen", () => {
  it("names an explicit single column rather than relying on bare `grid`", () => {
    expect(src).toContain('className="grid grid-cols-1 gap-2.5"');
  });

  it("lets every gateway card shrink below its own text", () => {
    // One per gateway: Flex League, Team League, Tournaments. Missing it on
    // any one of them re-widens the whole track, because a grid column is as
    // wide as its widest item.
    const wrappers = src.match(/<motion\.div\s+className="min-w-0"/g) ?? [];
    expect(wrappers.length).toBe(3);
  });

  it("keeps the truncate that makes the shrink necessary", () => {
    // The pair is the point: truncate without min-w-0 overflows, and min-w-0
    // without truncate wraps into three lines. Both, or neither.
    expect(src).toContain("truncate");
  });

  it("says why, so nobody re-widens it", () => {
    expect(src).toContain("min-content");
  });
});
