/**
 * SB-05 — the Sessions tab restores scroll by content id, not by pixel.
 *
 * The router restores scroll by pixel offset, but the virtual list re-measures rows and the
 * list order changes between visits (live sessions float up, new sessions arrive). A pixel
 * offset then lands on a different session. The anchor is the session id of the first row
 * at the viewport top; on return it is looked up again in the fresh list.
 */
import { describe, expect, it } from "vitest";
import {
  SESSIONS_SCROLL_ANCHOR_KEY,
  captureScrollAnchorId,
  findScrollAnchorIndex,
  readScrollAnchor,
  writeScrollAnchor,
} from "@/lib/sessions-scroll-anchor";

const ROWS = [
  { id: "s-a", start: 0 },
  { id: "s-b", start: 240 },
  { id: "s-c", start: 480 },
];

describe("SB-05 captureScrollAnchorId", () => {
  it("returns the id of the row that contains the scroll offset", () => {
    expect(captureScrollAnchorId(ROWS, 0)).toBe("s-a");
    expect(captureScrollAnchorId(ROWS, 239)).toBe("s-a");
    expect(captureScrollAnchorId(ROWS, 240)).toBe("s-b");
    expect(captureScrollAnchorId(ROWS, 700)).toBe("s-c");
  });

  it("returns null for an empty list or a negative offset", () => {
    expect(captureScrollAnchorId([], 100)).toBeNull();
    expect(captureScrollAnchorId(ROWS, -5)).toBeNull();
  });
});

describe("SB-05 findScrollAnchorIndex", () => {
  it("finds the anchored session even after the list is reordered", () => {
    const next = ["s-new", "s-c", "s-a", "s-b"];
    expect(findScrollAnchorIndex(next, "s-b")).toBe(3);
    expect(findScrollAnchorIndex(next, "s-c")).toBe(1);
  });

  it("returns -1 when the anchored session left the list", () => {
    expect(findScrollAnchorIndex(["s-a", "s-c"], "s-b")).toBe(-1);
    expect(findScrollAnchorIndex(["s-a"], null)).toBe(-1);
  });
});

describe("SB-05 sessionStorage round trip", () => {
  it("writes and reads the anchor id under the sessions key", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    writeScrollAnchor("s-b", storage);
    expect(store.get(SESSIONS_SCROLL_ANCHOR_KEY)).toBe("s-b");
    expect(readScrollAnchor(storage)).toBe("s-b");
    writeScrollAnchor(null, storage);
    expect(readScrollAnchor(storage)).toBeNull();
  });

  it("tolerates a missing or throwing storage", () => {
    const throwing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(readScrollAnchor(throwing)).toBeNull();
    expect(() => writeScrollAnchor("s-a", throwing)).not.toThrow();
    expect(readScrollAnchor(undefined)).toBeNull();
  });
});
