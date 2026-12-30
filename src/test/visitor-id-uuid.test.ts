import { describe, expect, it } from "vitest";
import { getVisitorId, isValidUuid, newUuid } from "@/lib/visitor-id";

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("visitor id is always a UUID", () => {
  it("newUuid returns a v4 UUID", () => {
    expect(newUuid()).toMatch(UUID_V4_RE);
    expect(isValidUuid(newUuid())).toBe(true);
    expect(isValidUuid("1798602766852-9p97eq9m55p")).toBe(false);
    expect(isValidUuid(null)).toBe(false);
  });

  it("replaces a legacy timestamp visitor id saved in localStorage", () => {
    const store = new Map<string, string>([
      ["ilwir.visitor.id", "1798602766852-9p97eq9m55p"],
    ]);
    (globalThis as any).window = { location: { pathname: "/" } };
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    try {
      const id = getVisitorId();
      expect(isValidUuid(id)).toBe(true);
      expect(id).not.toBe("1798602766852-9p97eq9m55p");
      expect(store.get("ilwir.visitor.id")).toBe(id);
    } finally {
      delete (globalThis as any).window;
      delete (globalThis as any).localStorage;
    }
  });
});
